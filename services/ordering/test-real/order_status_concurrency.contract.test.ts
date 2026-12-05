import {
  ensureContractEnv,
  getTestPrisma,
  getTestRedis,
  truncateOrderingDb,
  flushOrderingRedis,
  disconnectTestInfra,
  internalRequest,
} from './contract-helper';
import { createOrderingApp } from '../src/app';
import { RedisCartRepository } from '../src/infrastructure/persistence/RedisCartRepository';
import { PrismaOrderRepository } from '../src/infrastructure/persistence/PrismaOrderRepository';
import { PrismaPaymentRepository } from '../src/infrastructure/persistence/PrismaPaymentRepository';
import { PrismaTransactionCoordinator } from '../src/infrastructure/persistence/PrismaTransactionCoordinator';
import { RedisServiceCallRepository } from '../src/infrastructure/persistence/RedisServiceCallRepository';
import { RedisEventPublisher } from '../src/infrastructure/events/RedisEventPublisher';
import {
  InMemoryCatalogValidationAdapter,
  InMemorySessionServiceAdapter,
} from '../src/infrastructure/fakes/InMemoryOrderingAdapters';
import { EventPublisher, OrderEvent, TableSessionDTO } from '@packages/shared-types';

describe('Contract - Concurrencia de estados con bloqueo optimista y Postgres real (E1-E5)', () => {
  const tenantId = 'tenant-o6-conc';
  const tableId = 'mesa-o6-1';
  const staffHeaders = {
    'x-tenant-id': tenantId,
    'x-user-id': 'staff-o6',
    'x-user-role': 'staff',
  };
  const adminHeaders = {
    'x-tenant-id': tenantId,
    'x-user-id': 'admin-o6',
    'x-user-role': 'admin',
  };

  let app: any;
  let sessionService: InMemorySessionServiceAdapter;
  let orderRepo: PrismaOrderRepository;
  let publishedOrderEvents: { tenantId: string; event: OrderEvent }[];

  beforeAll(async () => {
    await ensureContractEnv();
    const prisma = getTestPrisma();
    const redis = getTestRedis();

    orderRepo = new PrismaOrderRepository(prisma);
    const paymentRepo = new PrismaPaymentRepository(prisma);
    const cartRepo = new RedisCartRepository(redis);
    const serviceCallRepo = new RedisServiceCallRepository(redis);
    const redisPublisher = new RedisEventPublisher(redis);
    const txCoordinator = new PrismaTransactionCoordinator(prisma);
    const catalogValidation = new InMemoryCatalogValidationAdapter();
    sessionService = new InMemorySessionServiceAdapter({ autoCreateActive: false });

    publishedOrderEvents = [];
    const spyingEventPublisher: EventPublisher = {
      publishOrderEvent: async (tId, event) => {
        publishedOrderEvents.push({ tenantId: tId, event });
        await redisPublisher.publishOrderEvent(tId, event);
      },
      publishServiceCallEvent: async (tId, event) => {
        await redisPublisher.publishServiceCallEvent(tId, event);
      },
      publishCheckoutCompleted: async (tId, event) => {
        await redisPublisher.publishCheckoutCompleted(tId, event);
      },
    };

    app = createOrderingApp({
      prisma,
      redis,
      cartRepo,
      orderRepo,
      paymentRepo,
      catalogValidation,
      serviceCallRepo,
      eventPublisher: spyingEventPublisher,
      sessionService,
      txCoordinator,
    });
  });

  beforeEach(async () => {
    await flushOrderingRedis();
    await truncateOrderingDb();
    sessionService.sessions.clear();
    sessionService.closedSessions = [];
    publishedOrderEvents = [];
  });

  afterAll(async () => {
    await disconnectTestInfra();
  });

  function setupSession(sessionId: string): TableSessionDTO {
    const session: TableSessionDTO = {
      tenantId,
      sessionId,
      tableId,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    };
    sessionService.setSession(session);
    return session;
  }

  async function waitUntilBlockedOnOrderRow(
    blockerPid: number,
    timeoutMs = 4000
  ): Promise<boolean> {
    const prisma = getTestPrisma();
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const rows: Array<{ cnt: number }> = await prisma.$queryRaw`
        SELECT COUNT(*)::int AS cnt
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid <> ${blockerPid}
          AND state = 'active'
          AND wait_event_type = 'Lock'
          AND query ILIKE '%Order%'
      `;
      if (rows[0] && rows[0].cnt > 0) {
        return true;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  }

  async function runWithOpenOrderTransaction<T>(
    onTxLocked: (tx: any) => Promise<void>,
    launchConcurrent: () => Promise<T>
  ): Promise<T> {
    const prisma = getTestPrisma();
    let markTxLocked!: () => void;
    const txLocked = new Promise<void>((resolve) => {
      markTxLocked = resolve;
    });
    let releaseTx!: () => void;
    const txCanCommit = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    let blockerPid = 0;

    const txPromise = prisma.$transaction(
      async (tx) => {
        const pidRows: Array<{ pid: number }> = await tx.$queryRaw`
          SELECT pg_backend_pid()::int AS pid
        `;
        blockerPid = pidRows[0].pid;
        await onTxLocked(tx);
        markTxLocked();
        await txCanCommit;
      },
      { timeout: 15000, maxWait: 10000 }
    );

    await txLocked;
    const concurrentPromise = Promise.resolve().then(() => launchConcurrent());
    let blocked = false;
    try {
      blocked = await waitUntilBlockedOnOrderRow(blockerPid);
    } finally {
      releaseTx();
    }

    const [, concurrentResult] = await Promise.all([txPromise, concurrentPromise]);
    expect(blocked).toBe(true);
    return concurrentResult;
  }

  it('E1: transaccion cancela el pedido mientras updateOrderStatus pide IN_KITCHEN -> 409, sigue CANCELLED y sin historial nuevo tras CANCELLED', async () => {
    const prisma = getTestPrisma();
    const sessionId = 'sess-e1';
    const orderId = 'ord-e1';
    setupSession(sessionId);

    await prisma.order.create({
      data: {
        id: orderId,
        tenantId,
        sessionId,
        tableId,
        status: 'PLACED',
        kitchenStatus: 'PLACED',
        total: 30,
        items: {
          create: [
            {
              id: 'it-e1',
              productId: 'p-1',
              productName: 'Burger',
              unitPrice: 30,
              quantity: 1,
              destination: 'kitchen',
            },
          ],
        },
      },
    });

    const res = await runWithOpenOrderTransaction(
      async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: {
            status: 'CANCELLED',
            kitchenStatus: 'CANCELLED',
            cancelledAt: new Date(),
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId,
            fromStatus: 'PLACED',
            toStatus: 'CANCELLED',
            occurredAt: new Date(),
          },
        });
      },
      () =>
        internalRequest(app)
          .patch(`/orders/${orderId}/status`)
          .set(staffHeaders)
          .send({ status: 'IN_KITCHEN', destination: 'kitchen' })
    );

    expect(res.status).toBe(409);

    const dbOrder = await prisma.order.findUnique({ where: { id: orderId } });
    expect(dbOrder?.status).toBe('CANCELLED');
    expect(dbOrder?.kitchenStatus).toBe('CANCELLED');

    const history = await prisma.orderStatusEvent.findMany({
      where: { orderId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(history).toHaveLength(1);
    expect(history[0].toStatus).toBe('CANCELLED');
  });

  it('E2: transaccion avanza barra a IN_KITCHEN mientras caso de uso avanza cocina a IN_KITCHEN -> conserva ambos cambios y estado general IN_KITCHEN', async () => {
    const prisma = getTestPrisma();
    const sessionId = 'sess-e2';
    const orderId = 'ord-e2';
    setupSession(sessionId);

    await prisma.order.create({
      data: {
        id: orderId,
        tenantId,
        sessionId,
        tableId,
        status: 'PLACED',
        kitchenStatus: 'PLACED',
        barStatus: 'PLACED',
        total: 40,
        items: {
          create: [
            {
              id: 'it-e2-k',
              productId: 'p-k',
              productName: 'Pasta',
              unitPrice: 30,
              quantity: 1,
              destination: 'kitchen',
            },
            {
              id: 'it-e2-b',
              productId: 'p-b',
              productName: 'Limonada',
              unitPrice: 10,
              quantity: 1,
              destination: 'bar',
            },
          ],
        },
      },
    });

    const res = await runWithOpenOrderTransaction(
      async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: {
            barStatus: 'IN_KITCHEN',
          },
        });
      },
      () =>
        internalRequest(app)
          .patch(`/orders/${orderId}/status`)
          .set(staffHeaders)
          .send({ status: 'IN_KITCHEN', destination: 'kitchen' })
    );

    expect(res.status).toBe(200);
    expect(res.body.kitchenStatus).toBe('IN_KITCHEN');
    expect(res.body.barStatus).toBe('IN_KITCHEN');
    expect(res.body.status).toBe('IN_KITCHEN');

    const dbOrder = await prisma.order.findUnique({ where: { id: orderId } });
    expect(dbOrder?.kitchenStatus).toBe('IN_KITCHEN');
    expect(dbOrder?.barStatus).toBe('IN_KITCHEN');
    expect(dbOrder?.status).toBe('IN_KITCHEN');
  });

  it('E3: dos peticiones iguales a la vez para el mismo destino (PLACED -> IN_KITCHEN en cocina) -> una funciona (200) y la otra da 409, con un solo registro en el historial', async () => {
    const prisma = getTestPrisma();
    const redis = getTestRedis();
    const sessionId = 'sess-e3';
    const orderId = 'ord-e3';
    setupSession(sessionId);

    await prisma.order.create({
      data: {
        id: orderId,
        tenantId,
        sessionId,
        tableId,
        status: 'PLACED',
        kitchenStatus: 'PLACED',
        total: 25,
        items: {
          create: [
            {
              id: 'it-e3-k',
              productId: 'p-k',
              productName: 'Tacos',
              unitPrice: 25,
              quantity: 1,
              destination: 'kitchen',
            },
          ],
        },
      },
    });

    const raceOrderRepo = new PrismaOrderRepository(prisma);
    const origFindById = raceOrderRepo.findById.bind(raceOrderRepo);
    let initialReads = 0;
    let releaseReads!: () => void;
    const bothReadPromise = new Promise<void>((resolve) => {
      releaseReads = resolve;
    });

    raceOrderRepo.findById = async (tId: string, oId: string, tx?: any) => {
      const found = await origFindById(tId, oId, tx);
      if (oId === orderId && initialReads < 2) {
        initialReads += 1;
        if (initialReads === 2) {
          releaseReads();
        } else {
          await bothReadPromise;
        }
      }
      return found;
    };

    const raceApp = createOrderingApp({
      prisma,
      redis,
      cartRepo: new RedisCartRepository(redis),
      orderRepo: raceOrderRepo,
      paymentRepo: new PrismaPaymentRepository(prisma),
      catalogValidation: new InMemoryCatalogValidationAdapter(),
      serviceCallRepo: new RedisServiceCallRepository(redis),
      eventPublisher: new RedisEventPublisher(redis),
      sessionService,
      txCoordinator: new PrismaTransactionCoordinator(prisma),
    });

    const [res1, res2] = await Promise.all([
      internalRequest(raceApp)
        .patch(`/orders/${orderId}/status`)
        .set(staffHeaders)
        .send({ status: 'IN_KITCHEN', destination: 'kitchen' }),
      internalRequest(raceApp)
        .patch(`/orders/${orderId}/status`)
        .set(staffHeaders)
        .send({ status: 'IN_KITCHEN', destination: 'kitchen' }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const dbOrder = await prisma.order.findUnique({ where: { id: orderId } });
    expect(dbOrder?.status).toBe('IN_KITCHEN');
    expect(dbOrder?.kitchenStatus).toBe('IN_KITCHEN');

    const history = await prisma.orderStatusEvent.findMany({
      where: { orderId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(history).toHaveLength(1);
    expect(history[0].fromStatus).toBe('PLACED');
    expect(history[0].toStatus).toBe('IN_KITCHEN');
  });

  it('E4: transaccion pasa el pedido a READY y caso de uso lo cancela -> 409 y sigue READY', async () => {
    const prisma = getTestPrisma();
    const sessionId = 'sess-e4';
    const orderId = 'ord-e4';
    setupSession(sessionId);

    await prisma.order.create({
      data: {
        id: orderId,
        tenantId,
        sessionId,
        tableId,
        status: 'IN_KITCHEN',
        kitchenStatus: 'IN_KITCHEN',
        total: 35,
        items: {
          create: [
            {
              id: 'it-e4',
              productId: 'p-4',
              productName: 'Pollo',
              unitPrice: 35,
              quantity: 1,
              destination: 'kitchen',
            },
          ],
        },
      },
    });

    const res = await runWithOpenOrderTransaction(
      async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: {
            status: 'READY',
            kitchenStatus: 'READY',
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId,
            fromStatus: 'IN_KITCHEN',
            toStatus: 'READY',
            occurredAt: new Date(),
          },
        });
      },
      () =>
        internalRequest(app)
          .post(`/orders/${orderId}/cancel`)
          .set(adminHeaders)
          .send()
    );

    expect(res.status).toBe(409);

    const dbOrder = await prisma.order.findUnique({ where: { id: orderId } });
    expect(dbOrder?.status).toBe('READY');
    expect(dbOrder?.kitchenStatus).toBe('READY');

    const cancelHistory = await prisma.orderStatusEvent.findMany({
      where: { orderId, toStatus: 'CANCELLED' },
    });
    expect(cancelHistory).toHaveLength(0);
  });

  it('E5: transaccion pasa el pedido a DELIVERED mientras se cobra con closePendingOrders=true -> sigue DELIVERED, no se anuncia como cancelado y el importe lo incluye', async () => {
    const prisma = getTestPrisma();
    const sessionId = 'sess-e5';
    const deliveredOrderId = 'ord-e5-delivered';
    const pendingOrderId = 'ord-e5-pending';
    setupSession(sessionId);

    await prisma.order.create({
      data: {
        id: deliveredOrderId,
        tenantId,
        sessionId,
        tableId,
        status: 'READY',
        kitchenStatus: 'READY',
        total: 65,
        items: {
          create: [
            {
              id: 'it-e5-d',
              productId: 'p-5d',
              productName: 'Steak',
              unitPrice: 65,
              quantity: 1,
              destination: 'kitchen',
            },
          ],
        },
      },
    });

    await prisma.order.create({
      data: {
        id: pendingOrderId,
        tenantId,
        sessionId,
        tableId,
        status: 'PLACED',
        barStatus: 'PLACED',
        total: 15,
        items: {
          create: [
            {
              id: 'it-e5-p',
              productId: 'p-5p',
              productName: 'Cerveza',
              unitPrice: 15,
              quantity: 1,
              destination: 'bar',
            },
          ],
        },
      },
    });

    const res = await runWithOpenOrderTransaction(
      async (tx) => {
        await tx.order.update({
          where: { id: deliveredOrderId },
          data: {
            status: 'DELIVERED',
            kitchenStatus: 'DELIVERED',
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId: deliveredOrderId,
            fromStatus: 'READY',
            toStatus: 'DELIVERED',
            occurredAt: new Date(),
          },
        });
      },
      () =>
        internalRequest(app)
          .post('/checkout/confirm')
          .set(adminHeaders)
          .send({
            sessionId,
            tableId,
            method: 'CASH',
            closePendingOrders: true,
          })
    );

    expect(res.status).toBe(201);
    expect(res.body.payment.amount).toBe(80);
    expect(res.body.payment.ordersCount).toBe(2);

    const dbDelivered = await prisma.order.findUnique({ where: { id: deliveredOrderId } });
    expect(dbDelivered?.status).toBe('DELIVERED');
    expect(dbDelivered?.kitchenStatus).toBe('DELIVERED');
    expect(dbDelivered?.cancelReason).toBeNull();
    expect(dbDelivered?.cancelledAt).toBeNull();

    const dbPending = await prisma.order.findUnique({ where: { id: pendingOrderId } });
    expect(dbPending?.status).toBe('CANCELLED');
    expect(dbPending?.cancelReason).toBe('checkout');

    const deliveredCancelHistory = await prisma.orderStatusEvent.findMany({
      where: { orderId: deliveredOrderId, toStatus: 'CANCELLED' },
    });
    expect(deliveredCancelHistory).toHaveLength(0);

    const statusChangedForDelivered = publishedOrderEvents.filter(
      (e) =>
        e.event.type === 'order.status-changed' &&
        e.event.order.id === deliveredOrderId
    );
    expect(statusChangedForDelivered).toHaveLength(0);

    const statusChangedForPending = publishedOrderEvents.filter(
      (e) =>
        e.event.type === 'order.status-changed' &&
        e.event.order.id === pendingOrderId
    );
    expect(statusChangedForPending).toHaveLength(1);
    expect(statusChangedForPending[0].event.order.status).toBe('CANCELLED');
  });
});
