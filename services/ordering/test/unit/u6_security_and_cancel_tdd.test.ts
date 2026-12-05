import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createOrderingApp } from '../../src/app';
import { OrderUseCases } from '../../src/application/OrderUseCases';
import {
  InMemoryCartRepository,
  InMemoryCatalogValidationAdapter,
  InMemoryEventPublisher,
  InMemoryIdentitySettingsAdapter,
  InMemoryOrderRepository,
  InMemoryPaymentRepository,
  InMemoryServiceCallRepository,
  InMemorySessionServiceAdapter,
} from '../../src/infrastructure/fakes/InMemoryOrderingAdapters';
import { PrismaOrderRepository } from '../../src/infrastructure/persistence/PrismaOrderRepository';
import { ForbiddenError } from '../../src/domain/errors';
import { config } from '../../src/config';
import { OrderDTO } from '@packages/shared-types';

describe('U6 TDD — Q7 (Cancelación solo A/M + destinos), H1 (Role case-insensitive), H2 (Sesión explícita y GET /orders)', () => {
  const tenantId = 't-u6-sec';
  const sessionA = 's-u6-A';
  const sessionB = 's-u6-B';

  let cartRepo: InMemoryCartRepository;
  let orderRepo: InMemoryOrderRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let serviceCallRepo: InMemoryServiceCallRepository;
  let eventPublisher: InMemoryEventPublisher;
  let catalogValidation: InMemoryCatalogValidationAdapter;
  let sessionService: InMemorySessionServiceAdapter;
  let identitySettings: InMemoryIdentitySettingsAdapter;
  let orderUseCases: OrderUseCases;
  let app: any;

  function makeMixedOrder(id: string, sessionId = sessionA): OrderDTO {
    return {
      id,
      tenantId,
      sessionId,
      tableId: 'mesa-1',
      status: 'PLACED',
      kitchenStatus: 'PLACED',
      barStatus: 'PLACED',
      destinationStatus: { kitchen: 'PLACED', bar: 'PLACED' },
      total: 35,
      items: [
        {
          id: `${id}-it-k`,
          productId: 'p-k',
          productName: 'Burger',
          unitPrice: 25,
          quantity: 1,
          destination: 'kitchen',
          modifiers: [],
        },
        {
          id: `${id}-it-b`,
          productId: 'p-b',
          productName: 'Beer',
          unitPrice: 10,
          quantity: 1,
          destination: 'bar',
          modifiers: [],
        },
      ],
      createdAt: new Date().toISOString(),
    };
  }

  beforeEach(async () => {
    cartRepo = new InMemoryCartRepository();
    orderRepo = new InMemoryOrderRepository();
    paymentRepo = new InMemoryPaymentRepository();
    serviceCallRepo = new InMemoryServiceCallRepository();
    eventPublisher = new InMemoryEventPublisher();
    catalogValidation = new InMemoryCatalogValidationAdapter();
    catalogValidation.products = [
      {
        productId: 'p-k',
        name: 'Burger',
        price: 25,
        isAvailable: true,
        destination: 'kitchen',
        modifierGroups: [],
      },
    ];
    sessionService = new InMemorySessionServiceAdapter({ autoCreateActive: false });
    sessionService.setSession({
      tenantId,
      sessionId: sessionA,
      tableId: 'mesa-1',
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
    sessionService.setSession({
      tenantId,
      sessionId: sessionB,
      tableId: 'mesa-2',
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
    identitySettings = new InMemoryIdentitySettingsAdapter();

    orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      catalogValidation,
      eventPublisher,
      paymentRepo,
      sessionService,
      undefined,
      identitySettings
    );

    app = createOrderingApp({
      cartRepo,
      orderRepo,
      paymentRepo,
      serviceCallRepo,
      eventPublisher,
      catalogValidation,
      sessionService,
      identitySettings,
    });

    await orderRepo.save(tenantId, makeMixedOrder('ord-a-1', sessionA));
    await orderRepo.save(tenantId, makeMixedOrder('ord-b-1', sessionB));
  });

  describe('Q7 — Solo ADMIN y MANAGER cancelan por /status o /cancel, y también cancelan kitchenStatus/barStatus', () => {
    it.each(['STAFF', 'WAITER', 'MONITOR'])('rechaza PATCH /orders/:id/status -> CANCELLED para rol %s con 403 FORBIDDEN', async (role) => {
      const res = await request(app)
        .patch('/orders/ord-a-1/status')
        .set('x-tenant-id', tenantId)
        .set('x-user-role', role)
        .send({ status: 'CANCELLED' });

      expect(res.status).toBe(403);
      expect(res.body.error?.code).toBe('FORBIDDEN');

      const unchanged = await orderRepo.findById(tenantId, 'ord-a-1');
      expect(unchanged?.status).toBe('PLACED');
    });

    it.each(['ADMIN', 'MANAGER'])('permite PATCH /orders/:id/status -> CANCELLED para %s y cancela kitchenStatus y barStatus', async (role) => {
      const res = await request(app)
        .patch('/orders/ord-a-1/status')
        .set('x-tenant-id', tenantId)
        .set('x-user-role', role)
        .send({ status: 'CANCELLED' });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(res.body.kitchenStatus).toBe('CANCELLED');
      expect(res.body.barStatus).toBe('CANCELLED');
      expect(res.body.destinationStatus).toEqual({
        kitchen: 'CANCELLED',
        bar: 'CANCELLED',
      });
    });

    it('POST /orders/:id/cancel por ADMIN también pasa kitchenStatus y barStatus a CANCELLED', async () => {
      const res = await request(app)
        .post('/orders/ord-a-1/cancel')
        .set('x-tenant-id', tenantId)
        .set('x-user-role', 'ADMIN')
        .send();

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(res.body.kitchenStatus).toBe('CANCELLED');
      expect(res.body.barStatus).toBe('CANCELLED');
    });

    it('PrismaOrderRepository.cancel actualiza kitchenStatus y barStatus no nulos a CANCELLED', async () => {
      const updateCalls: any[] = [];
      const currentRecord = {
        id: 'ord-p-1',
        tenantId,
        sessionId: sessionA,
        tableId: 'mesa-1',
        status: 'IN_KITCHEN',
        kitchenStatus: 'IN_KITCHEN',
        barStatus: null as string | null,
        total: 25,
        delayMinutes: 0,
        createdAt: new Date(),
        cancelledAt: null as Date | null,
        items: [],
      };
      const mockTx: any = {
        order: {
          findFirst: jest.fn(async () => ({ ...currentRecord })),
          updateMany: jest.fn(async (args: any) => {
            updateCalls.push(args);
            currentRecord.status = args.data.status;
            currentRecord.kitchenStatus = args.data.kitchenStatus ?? currentRecord.kitchenStatus;
            currentRecord.cancelledAt = args.data.cancelledAt;
            return { count: 1 };
          }),
        },
        orderStatusEvent: {
          create: jest.fn().mockResolvedValue({}),
        },
      };
      const mockPrisma: any = {
        $transaction: jest.fn(async (fn: any) => fn(mockTx)),
      };

      const prismaRepo = new PrismaOrderRepository(mockPrisma);
      await prismaRepo.cancel(tenantId, 'ord-p-1', new Date());

      expect(updateCalls).toHaveLength(1);
      expect(updateCalls[0].data.status).toBe('CANCELLED');
      expect(updateCalls[0].data.kitchenStatus).toBe('CANCELLED');
      expect(updateCalls[0].data.barStatus).toBeUndefined();
    });
  });

  describe('H1 — Comparación de roles insensible a mayúsculas en getOrder y rutas', () => {
    it('OrderUseCases.getOrder rechaza con ForbiddenError cuando role es GUEST en mayúsculas y sessionId es de otra sesión', async () => {
      await expect(
        orderUseCases.getOrder.execute({
          tenantId,
          orderId: 'ord-a-1',
          requester: { role: 'GUEST', sessionId: sessionB },
        })
      ).rejects.toThrow(ForbiddenError);
    });

    it('GET /orders/:id con x-user-role: GUEST de otra sesión devuelve 403 FORBIDDEN', async () => {
      const res = await request(app)
        .get('/orders/ord-a-1')
        .set('x-tenant-id', tenantId)
        .set('x-user-role', 'GUEST')
        .set('x-session-id', sessionB);

      expect(res.status).toBe(403);
      expect(res.body.error?.code).toBe('FORBIDDEN');
    });

    it('GET /orders/:id con JWT role: GUEST de la misma sesión devuelve 200', async () => {
      const guestToken = jwt.sign({ tenantId, role: 'GUEST', sessionId: sessionA }, config.jwtSecret);
      const res = await request(app)
        .get('/orders/ord-a-1')
        .set('authorization', `Bearer ${guestToken}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe('ord-a-1');
    });
  });

  describe('H2 — Restricción de sesión explícita en /cart* y acceso en GET /orders', () => {
    it.each(['CASHIER', 'MONITOR', 'CUSTOMER'])(
      'JWT de rol %s intentando fijar body.sessionId en POST /cart/items recibe 403 FORBIDDEN',
      async (role) => {
        const token = jwt.sign({ tenantId, userId: 'u-1', role }, config.jwtSecret);
        const res = await request(app)
          .post('/cart/items')
          .set('authorization', `Bearer ${token}`)
          .send({
            sessionId: sessionA,
            productId: 'p-k',
            quantity: 1,
            display: { productName: 'Burger', unitPrice: 25, modifierNames: [] },
          });

        expect(res.status).toBe(403);
        expect(res.body.error?.code).toBe('FORBIDDEN');
      }
    );

    it.each(['CASHIER', 'MONITOR', 'CUSTOMER'])(
      'Headers x-user-role %s con x-session-id en GET /cart y POST /cart/confirm recibe 403 FORBIDDEN',
      async (role) => {
        const getRes = await request(app)
          .get('/cart')
          .set('x-tenant-id', tenantId)
          .set('x-user-role', role)
          .set('x-session-id', sessionA);

        expect(getRes.status).toBe(403);
        expect(getRes.body.error?.code).toBe('FORBIDDEN');

        const confirmRes = await request(app)
          .post('/cart/confirm')
          .set('x-tenant-id', tenantId)
          .set('x-user-role', role)
          .send({ sessionId: sessionA });

        expect(confirmRes.status).toBe(403);
        expect(confirmRes.body.error?.code).toBe('FORBIDDEN');
      }
    );

    it.each(['ADMIN', 'MANAGER', 'STAFF', 'WAITER'])(
      'Rol %s puede operar el carrito con sesión explícita (body.sessionId o x-session-id)',
      async (role) => {
        const token = jwt.sign({ tenantId, userId: 'u-staff', role }, config.jwtSecret);
        const res = await request(app)
          .post('/cart/items')
          .set('authorization', `Bearer ${token}`)
          .send({
            sessionId: sessionA,
            productId: 'p-k',
            quantity: 1,
            display: { productName: 'Burger', unitPrice: 25, modifierNames: [] },
          });

        expect(res.status).toBe(201);
        expect(res.body.sessionId).toBe(sessionA);
      }
    );

    it.each(['CASHIER', 'CUSTOMER'])(
      'GET /orders con rol %s recibe 403 FORBIDDEN (con o sin x-session-id)',
      async (role) => {
        const resNoSession = await request(app)
          .get('/orders')
          .set('x-tenant-id', tenantId)
          .set('x-user-role', role);

        expect(resNoSession.status).toBe(403);
        expect(resNoSession.body.error?.code).toBe('FORBIDDEN');

        const resWithSession = await request(app)
          .get('/orders')
          .set('x-tenant-id', tenantId)
          .set('x-user-role', role)
          .set('x-session-id', sessionA);

        expect(resWithSession.status).toBe(403);
        expect(resWithSession.body.error?.code).toBe('FORBIDDEN');
      }
    );

    it('GET /orders con rol MONITOR devuelve 200 con las órdenes del tenant', async () => {
      const res = await request(app)
        .get('/orders')
        .set('x-tenant-id', tenantId)
        .set('x-user-role', 'MONITOR');

      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThanOrEqual(2);
    });

    it('CASHIER sigue pudiendo confirmar checkout con body.sessionId en POST /checkout/confirm', async () => {
      await orderRepo.updateStatus(tenantId, 'ord-a-1', 'DELIVERED', new Date());
      const token = jwt.sign({ tenantId, userId: 'cashier-1', role: 'CASHIER' }, config.jwtSecret);

      const res = await request(app)
        .post('/checkout/confirm')
        .set('authorization', `Bearer ${token}`)
        .send({
          sessionId: sessionA,
          method: 'CASH',
        });

      expect(res.status).toBe(201);
      expect(res.body.payment.amount).toBe(35);
    });
  });
});
