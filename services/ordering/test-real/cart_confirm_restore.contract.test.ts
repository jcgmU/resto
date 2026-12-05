import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { PrismaOrderRepository } from '../src/infrastructure/persistence/PrismaOrderRepository';
import { PrismaPaymentRepository } from '../src/infrastructure/persistence/PrismaPaymentRepository';
import { RedisCartRepository } from '../src/infrastructure/persistence/RedisCartRepository';
import { PrismaTransactionCoordinator } from '../src/infrastructure/persistence/PrismaTransactionCoordinator';
import { OrderUseCases } from '../src/application/OrderUseCases';
import { CartUseCases } from '../src/application/CartUseCases';
import {
  CatalogUnreachableError,
  ProductNotFoundError,
  ProductUnavailableError,
} from '../src/domain/errors';
import {
  CatalogValidationPort,
  EventPublisher,
  SessionServicePort,
} from '@packages/shared-types';

describe('Ordering Real - Cart Restore on Pre-Save confirmOrder Failure (U5)', () => {
  let prisma: PrismaClient;
  let redis: Redis;
  let orderRepo: PrismaOrderRepository;
  let paymentRepo: PrismaPaymentRepository;
  let cartRepo: RedisCartRepository;
  let txCoordinator: PrismaTransactionCoordinator;

  const tenantId = `tenant-u5-${Date.now()}`;
  const tableId = 'table-u5-1';

  const sessionService: SessionServicePort = {
    closeSession: async () => {},
    getSession: async (t, s) => ({
      sessionId: s,
      tenantId: t,
      tableId,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    }),
  };

  const reservationRedisKey = (t: string, s: string) => `cart:reservation:${t}:${s}`;

  beforeAll(async () => {
    const dbUrl = process.env.ORDERING_DATABASE_URL;
    if (!dbUrl) {
      throw new Error(
        'Missing required env ORDERING_DATABASE_URL for test:real (refusing to fall back to dev database)'
      );
    }
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      throw new Error(
        'Missing required env REDIS_URL for test:real (refusing to fall back to dev Redis)'
      );
    }

    prisma = new PrismaClient({
      datasources: {
        db: { url: dbUrl },
      },
    });
    await prisma.$connect();

    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });

    orderRepo = new PrismaOrderRepository(prisma);
    paymentRepo = new PrismaPaymentRepository(prisma);
    cartRepo = new RedisCartRepository(redis);
    txCoordinator = new PrismaTransactionCoordinator(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.orderItemModifier
        .deleteMany({
          where: { orderItem: { order: { tenantId } } },
        })
        .catch(() => {});
      await prisma.orderItem
        .deleteMany({
          where: { order: { tenantId } },
        })
        .catch(() => {});
      await prisma.order
        .deleteMany({
          where: { tenantId },
        })
        .catch(() => {});
      await prisma.payment
        .deleteMany({
          where: { tenantId },
        })
        .catch(() => {});
      await prisma
        .$executeRawUnsafe('DELETE FROM "cart_reservation_fences" WHERE "tenant_id" = $1', tenantId)
        .catch(() => {});
      await prisma.$disconnect();
    }
    if (redis) {
      const keys = await redis.keys(`*${tenantId}*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
      await redis.quit();
    }
  });

  it('C1: catalog failure (503/network) during confirmOrder preserves cart items/quantities and leaves no reservation in Redis', async () => {
    const sessionId = `s-u5-c1-${Date.now()}`;
    const cartUseCases = new CartUseCases(cartRepo, paymentRepo, sessionService, orderRepo, txCoordinator);

    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-c1-A',
      quantity: 2,
      modifiers: [],
      display: {
        productName: 'Producto C1 A',
        unitPrice: 15.0,
        modifierNames: [],
      },
    });

    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-c1-B',
      quantity: 1,
      modifiers: [],
      display: {
        productName: 'Producto C1 B',
        unitPrice: 25.0,
        modifierNames: [],
      },
    });

    const failingCatalog: CatalogValidationPort = {
      getOrderableProducts: async () => {
        throw new CatalogUnreachableError('Catalog HTTP error: 503');
      },
    };

    const mockEventPublisher: EventPublisher = {
      publishOrderEvent: jest.fn().mockResolvedValue(undefined),
      publishCheckoutCompleted: jest.fn().mockResolvedValue(undefined),
      publishServiceCallEvent: jest.fn().mockResolvedValue(undefined),
    };

    const orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      failingCatalog,
      mockEventPublisher,
      paymentRepo,
      sessionService,
      txCoordinator
    );

    await expect(
      orderUseCases.confirmOrder.execute({ tenantId, sessionId, tableId })
    ).rejects.toThrow(CatalogUnreachableError);

    const liveCart = await cartRepo.get(tenantId, sessionId, 7200);
    expect(liveCart.items).toHaveLength(2);
    expect(liveCart.items.find((i) => i.productId === 'prod-c1-A')?.quantity).toBe(2);
    expect(liveCart.items.find((i) => i.productId === 'prod-c1-B')?.quantity).toBe(1);

    expect(await redis.exists(reservationRedisKey(tenantId, sessionId))).toBe(0);
    expect(await cartRepo.findReservation(tenantId, sessionId)).toBeNull();
    expect(await orderRepo.listBySession(tenantId, sessionId)).toHaveLength(0);
    expect(mockEventPublisher.publishOrderEvent).not.toHaveBeenCalled();
  });

  it('C2: unavailable or missing product from catalog preserves cart items/quantities and leaves no reservation in Redis', async () => {
    const cartUseCases = new CartUseCases(cartRepo, paymentRepo, sessionService, orderRepo, txCoordinator);

    // Case 2a: product returned with isAvailable: false
    const sessionUnavail = `s-u5-c2-unavail-${Date.now()}`;
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId: sessionUnavail,
      productId: 'prod-c2-ok',
      quantity: 1,
      modifiers: [],
      display: {
        productName: 'Producto OK',
        unitPrice: 10.0,
        modifierNames: [],
      },
    });
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId: sessionUnavail,
      productId: 'prod-c2-unavail',
      quantity: 3,
      modifiers: [],
      display: {
        productName: 'Producto Agotado',
        unitPrice: 18.0,
        modifierNames: [],
      },
    });

    const unavailableCatalog: CatalogValidationPort = {
      getOrderableProducts: async () => [
        {
          productId: 'prod-c2-ok',
          name: 'Producto OK',
          price: 10.0,
          isAvailable: true,
          modifierGroups: [],
        },
        {
          productId: 'prod-c2-unavail',
          name: 'Producto Agotado',
          price: 18.0,
          isAvailable: false,
          modifierGroups: [],
        },
      ],
    };

    const orderUseCasesUnavail = new OrderUseCases(
      orderRepo,
      cartRepo,
      unavailableCatalog,
      undefined,
      paymentRepo,
      sessionService,
      txCoordinator
    );

    await expect(
      orderUseCasesUnavail.confirmOrder.execute({
        tenantId,
        sessionId: sessionUnavail,
        tableId,
      })
    ).rejects.toThrow(ProductUnavailableError);

    const cartAfterUnavail = await cartRepo.get(tenantId, sessionUnavail, 7200);
    expect(cartAfterUnavail.items).toHaveLength(2);
    expect(cartAfterUnavail.items.find((i) => i.productId === 'prod-c2-ok')?.quantity).toBe(1);
    expect(cartAfterUnavail.items.find((i) => i.productId === 'prod-c2-unavail')?.quantity).toBe(3);
    expect(await redis.exists(reservationRedisKey(tenantId, sessionUnavail))).toBe(0);
    expect(await cartRepo.findReservation(tenantId, sessionUnavail)).toBeNull();
    expect(await orderRepo.listBySession(tenantId, sessionUnavail)).toHaveLength(0);

    // Case 2b: product missing from catalog response
    const sessionMissing = `s-u5-c2-missing-${Date.now()}`;
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId: sessionMissing,
      productId: 'prod-c2-present',
      quantity: 2,
      modifiers: [],
      display: {
        productName: 'Producto Presente',
        unitPrice: 12.0,
        modifierNames: [],
      },
    });
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId: sessionMissing,
      productId: 'prod-c2-missing',
      quantity: 4,
      modifiers: [],
      display: {
        productName: 'Producto Faltante',
        unitPrice: 14.0,
        modifierNames: [],
      },
    });

    const missingCatalog: CatalogValidationPort = {
      getOrderableProducts: async () => [
        {
          productId: 'prod-c2-present',
          name: 'Producto Presente',
          price: 12.0,
          isAvailable: true,
          modifierGroups: [],
        },
      ],
    };

    const orderUseCasesMissing = new OrderUseCases(
      orderRepo,
      cartRepo,
      missingCatalog,
      undefined,
      paymentRepo,
      sessionService,
      txCoordinator
    );

    await expect(
      orderUseCasesMissing.confirmOrder.execute({
        tenantId,
        sessionId: sessionMissing,
        tableId,
      })
    ).rejects.toThrow(ProductNotFoundError);

    const cartAfterMissing = await cartRepo.get(tenantId, sessionMissing, 7200);
    expect(cartAfterMissing.items).toHaveLength(2);
    expect(cartAfterMissing.items.find((i) => i.productId === 'prod-c2-present')?.quantity).toBe(2);
    expect(cartAfterMissing.items.find((i) => i.productId === 'prod-c2-missing')?.quantity).toBe(4);
    expect(await redis.exists(reservationRedisKey(tenantId, sessionMissing))).toBe(0);
    expect(await cartRepo.findReservation(tenantId, sessionMissing)).toBeNull();
    expect(await orderRepo.listBySession(tenantId, sessionMissing)).toHaveLength(0);
  });

  it('C3: retrying confirmOrder with healthy catalog after C1 catalog failure creates a single order in Postgres with original quantities', async () => {
    const sessionId = `s-u5-c3-${Date.now()}`;
    const cartUseCases = new CartUseCases(cartRepo, paymentRepo, sessionService, orderRepo, txCoordinator);

    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-c3-A',
      quantity: 2,
      modifiers: [],
      display: {
        productName: 'Producto C3 A',
        unitPrice: 15.0,
        modifierNames: [],
      },
    });

    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-c3-B',
      quantity: 3,
      modifiers: [],
      display: {
        productName: 'Producto C3 B',
        unitPrice: 10.0,
        modifierNames: [],
      },
    });

    let shouldFail = true;
    const toggleCatalog: CatalogValidationPort = {
      getOrderableProducts: async (_t, productIds) => {
        if (shouldFail) {
          throw new CatalogUnreachableError('Catalog HTTP error: 503');
        }
        return productIds.map((pid) => ({
          productId: pid,
          name: `Prod-${pid}`,
          price: pid === 'prod-c3-A' ? 15.0 : 10.0,
          isAvailable: true,
          modifierGroups: [],
        }));
      },
    };

    const orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      toggleCatalog,
      undefined,
      paymentRepo,
      sessionService,
      txCoordinator
    );

    // 1. Primer intento falla en catálogo
    await expect(
      orderUseCases.confirmOrder.execute({ tenantId, sessionId, tableId })
    ).rejects.toThrow(CatalogUnreachableError);

    expect(await redis.exists(reservationRedisKey(tenantId, sessionId))).toBe(0);
    const cartBetweenAttempts = await cartRepo.get(tenantId, sessionId, 7200);
    expect(cartBetweenAttempts.items).toHaveLength(2);
    expect(await orderRepo.listBySession(tenantId, sessionId)).toHaveLength(0);

    // 2. Reintentar confirmOrder con catálogo sano
    shouldFail = false;
    const confirmedOrder = await orderUseCases.confirmOrder.execute({
      tenantId,
      sessionId,
      tableId,
    });

    expect(confirmedOrder.id).toBeDefined();
    expect(confirmedOrder.total).toBe(60.0);

    const ordersInDb = await orderRepo.listBySession(tenantId, sessionId);
    expect(ordersInDb).toHaveLength(1);
    expect(ordersInDb[0].id).toBe(confirmedOrder.id);
    expect(ordersInDb[0].items).toHaveLength(2);
    expect(ordersInDb[0].items.find((i) => i.productId === 'prod-c3-A')?.quantity).toBe(2);
    expect(ordersInDb[0].items.find((i) => i.productId === 'prod-c3-B')?.quantity).toBe(3);

    const cartAfterRetry = await cartRepo.get(tenantId, sessionId, 7200);
    expect(cartAfterRetry.items).toHaveLength(0);
    expect(await redis.exists(reservationRedisKey(tenantId, sessionId))).toBe(0);
  });

  it('C4: concurrent addCartItem of same product while reservation is active and catalog rejects merges quantities once without loss or duplication', async () => {
    const sessionId = `s-u5-c4-${Date.now()}`;
    const cartUseCases = new CartUseCases(cartRepo, paymentRepo, sessionService, orderRepo, txCoordinator);

    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-c4-same',
      quantity: 2,
      modifiers: [],
      display: {
        productName: 'Producto C4 Same',
        unitPrice: 12.0,
        modifierNames: [],
      },
    });

    let catalogEnteredResolve!: () => void;
    const catalogEntered = new Promise<void>((resolve) => {
      catalogEnteredResolve = resolve;
    });

    let rejectCatalog!: () => void;
    const catalogBarrier = new Promise<never>((_resolve, reject) => {
      rejectCatalog = () => reject(new CatalogUnreachableError('Catalog HTTP error: 503'));
    });

    const deferredFailingCatalog: CatalogValidationPort = {
      getOrderableProducts: async () => {
        catalogEnteredResolve();
        return catalogBarrier;
      },
    };

    const orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      deferredFailingCatalog,
      undefined,
      paymentRepo,
      sessionService,
      txCoordinator
    );

    const confirmPromise = orderUseCases.confirmOrder.execute({
      tenantId,
      sessionId,
      tableId,
    });

    await catalogEntered;

    // Mientras la reserva está activa y antes de rechazar el catálogo, otro comensal añade 3 del mismo producto
    expect(await redis.exists(reservationRedisKey(tenantId, sessionId))).toBe(1);

    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-c4-same',
      quantity: 3,
      modifiers: [],
      display: {
        productName: 'Producto C4 Same',
        unitPrice: 12.0,
        modifierNames: [],
      },
    });

    rejectCatalog();

    await expect(confirmPromise).rejects.toThrow(CatalogUnreachableError);

    const liveCart = await cartRepo.get(tenantId, sessionId, 7200);
    expect(liveCart.items).toHaveLength(1);
    expect(liveCart.items[0].productId).toBe('prod-c4-same');
    expect(liveCart.items[0].quantity).toBe(5);
    expect(liveCart.items[0].lineTotal).toBe(60.0);

    expect(await redis.exists(reservationRedisKey(tenantId, sessionId))).toBe(0);
    expect(await cartRepo.findReservation(tenantId, sessionId)).toBeNull();
    expect(await orderRepo.listBySession(tenantId, sessionId)).toHaveLength(0);
  });
});
