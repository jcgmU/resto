import request from 'supertest';
import { createOrderingApp } from '../../src/app';
import { OrderUseCases } from '../../src/application/OrderUseCases';
import { CheckoutUseCases } from '../../src/application/CheckoutUseCases';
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
import { errorHandler } from '../../src/interfaces/http/middleware/errorHandler';
import { InvalidStatusTransitionError, OrderStatusConflictError } from '../../src/domain/errors';
import { OrderDTO } from '@packages/shared-types';

describe('U1 (O6) — Optimistic locking, terminal guards & non-regressive destination status', () => {
  const tenantId = 't-u1-lock';
  const sessionId = 's-u1-lock';
  const tableId = 'mesa-u1';

  let cartRepo: InMemoryCartRepository;
  let orderRepo: InMemoryOrderRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let serviceCallRepo: InMemoryServiceCallRepository;
  let eventPublisher: InMemoryEventPublisher;
  let catalogValidation: InMemoryCatalogValidationAdapter;
  let sessionService: InMemorySessionServiceAdapter;
  let identitySettings: InMemoryIdentitySettingsAdapter;
  let orderUseCases: OrderUseCases;
  let checkoutUseCases: CheckoutUseCases;
  let app: any;

  function makeMixedOrder(
    id: string,
    overrides: Partial<OrderDTO> = {}
  ): OrderDTO {
    return {
      id,
      tenantId,
      sessionId,
      tableId,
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
      ...overrides,
    };
  }

  function makeBarOnlyOrder(
    id: string,
    overrides: Partial<OrderDTO> = {}
  ): OrderDTO {
    return {
      id,
      tenantId,
      sessionId,
      tableId,
      status: 'PLACED',
      barStatus: 'PLACED',
      destinationStatus: { bar: 'PLACED' },
      total: 10,
      items: [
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
      ...overrides,
    };
  }

  beforeEach(() => {
    cartRepo = new InMemoryCartRepository();
    orderRepo = new InMemoryOrderRepository();
    paymentRepo = new InMemoryPaymentRepository();
    serviceCallRepo = new InMemoryServiceCallRepository();
    eventPublisher = new InMemoryEventPublisher();
    catalogValidation = new InMemoryCatalogValidationAdapter();
    sessionService = new InMemorySessionServiceAdapter({ autoCreateActive: false });
    sessionService.setSession({
      tenantId,
      sessionId,
      tableId,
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

    checkoutUseCases = new CheckoutUseCases(
      orderRepo,
      paymentRepo,
      sessionService,
      cartRepo,
      serviceCallRepo,
      eventPublisher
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
  });

  test('E6: avanzar sin destino a IN_KITCHEN en pedido mixto con barra READY y cocina PLACED no retrocede barra', async () => {
    await orderRepo.save(
      tenantId,
      makeMixedOrder('ord-e6', {
        status: 'PLACED',
        kitchenStatus: 'PLACED',
        barStatus: 'READY',
        destinationStatus: { kitchen: 'PLACED', bar: 'READY' },
      })
    );

    const updated = await orderUseCases.updateOrderStatus.execute({
      tenantId,
      orderId: 'ord-e6',
      status: 'IN_KITCHEN',
    });

    expect(updated.kitchenStatus).toBe('IN_KITCHEN');
    expect(updated.barStatus).toBe('READY');
    expect(updated.destinationStatus).toEqual({
      kitchen: 'IN_KITCHEN',
      bar: 'READY',
    });
    expect(updated.status).toBe('IN_KITCHEN');
  });

  test('E7: un pedido CANCELLED que solo es de barra rechaza cambio de estado para destino kitchen con 409', async () => {
    await orderRepo.save(
      tenantId,
      makeBarOnlyOrder('ord-e7-cancelled', {
        status: 'CANCELLED',
        barStatus: 'CANCELLED',
        kitchenStatus: undefined,
        destinationStatus: { bar: 'CANCELLED' },
      })
    );

    const res = await request(app)
      .patch('/orders/ord-e7-cancelled/status')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({ status: 'IN_KITCHEN', destination: 'kitchen' });

    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('INVALID_STATUS_TRANSITION');
    expect(eventPublisher.orderEvents).toHaveLength(0);

    const persisted = await orderRepo.findById(tenantId, 'ord-e7-cancelled');
    expect(persisted?.status).toBe('CANCELLED');
    expect(persisted?.kitchenStatus).toBeUndefined();
  });

  test('E7b: un pedido DELIVERED que solo es de barra rechaza cambio de estado para destino kitchen con 409', async () => {
    await orderRepo.save(
      tenantId,
      makeBarOnlyOrder('ord-e7-delivered', {
        status: 'DELIVERED',
        barStatus: 'DELIVERED',
        kitchenStatus: undefined,
        destinationStatus: { bar: 'DELIVERED' },
      })
    );

    const res = await request(app)
      .patch('/orders/ord-e7-delivered/status')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({ status: 'IN_KITCHEN', destination: 'kitchen' });

    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('INVALID_STATUS_TRANSITION');
  });

  test('E8: ORDER_STATUS_CONFLICT sale como HTTP 409 desde errorHandler y desde ruta HTTP', async () => {
    const conflictErr = new OrderStatusConflictError();
    expect(conflictErr.code).toBe('ORDER_STATUS_CONFLICT');

    const mockRes: any = {
      statusCode: 0,
      body: null as any,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: any) {
        this.body = payload;
        return this;
      },
    };

    errorHandler(conflictErr, {} as any, mockRes, jest.fn());
    expect(mockRes.statusCode).toBe(409);
    expect(mockRes.body?.error?.code).toBe('ORDER_STATUS_CONFLICT');

    await orderRepo.save(tenantId, makeMixedOrder('ord-e8'));
    jest.spyOn(orderRepo, 'updateStatus').mockRejectedValue(conflictErr);

    const res = await request(app)
      .patch('/orders/ord-e8/status')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({ status: 'IN_KITCHEN', destination: 'kitchen' });

    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('ORDER_STATUS_CONFLICT');
  });

  test('Reintentos: ante ORDER_STATUS_CONFLICT relee, revalida hasta 3 intentos y publica order.status-changed UNA sola vez con el previousStatus del intento guardado', async () => {
    await orderRepo.save(
      tenantId,
      makeMixedOrder('ord-retry', {
        status: 'PLACED',
        kitchenStatus: 'PLACED',
        barStatus: 'PLACED',
        destinationStatus: { kitchen: 'PLACED', bar: 'PLACED' },
      })
    );

    const origUpdateStatus = orderRepo.updateStatus.bind(orderRepo);
    let calls = 0;
    jest.spyOn(orderRepo, 'updateStatus').mockImplementation(async (...args: any[]) => {
      calls += 1;
      if (calls === 1) {
        // Simular que barra avanzó mientras cocina intentaba guardar
        await origUpdateStatus(tenantId, 'ord-retry', 'PLACED', new Date(), {
          barStatus: 'IN_KITCHEN',
        });
        throw Object.assign(new Error('ORDER_STATUS_CONFLICT'), {
          code: 'ORDER_STATUS_CONFLICT',
        });
      }
      return (origUpdateStatus as any)(...args);
    });

    const updated = await orderUseCases.updateOrderStatus.execute({
      tenantId,
      orderId: 'ord-retry',
      status: 'IN_KITCHEN',
      destination: 'kitchen',
    });

    expect(calls).toBe(2);
    expect(updated.kitchenStatus).toBe('IN_KITCHEN');
    expect(updated.barStatus).toBe('IN_KITCHEN');
    expect(updated.status).toBe('IN_KITCHEN');
    expect(eventPublisher.orderEvents).toHaveLength(1);
    expect(eventPublisher.orderEvents[0].event.previousStatus).toBe('PLACED');
  });

  test('Reintentos agotados: tras 3 conflictos deja salir ORDER_STATUS_CONFLICT sin publicar eventos', async () => {
    await orderRepo.save(tenantId, makeMixedOrder('ord-exhaust'));
    const conflictErr = Object.assign(new Error('ORDER_STATUS_CONFLICT'), {
      code: 'ORDER_STATUS_CONFLICT',
    });
    const spy = jest.spyOn(orderRepo, 'updateStatus').mockRejectedValue(conflictErr);

    await expect(
      orderUseCases.updateOrderStatus.execute({
        tenantId,
        orderId: 'ord-exhaust',
        status: 'IN_KITCHEN',
        destination: 'kitchen',
      })
    ).rejects.toMatchObject({ code: 'ORDER_STATUS_CONFLICT' });

    expect(spy).toHaveBeenCalledTimes(3);
    expect(eventPublisher.orderEvents).toHaveLength(0);
  });

  test('InMemoryOrderRepository: expectedState incompatible lanza ORDER_STATUS_CONFLICT sin guardar historial', async () => {
    await orderRepo.save(tenantId, makeMixedOrder('ord-inmem'));

    await expect(
      (orderRepo as any).updateStatus(
        tenantId,
        'ord-inmem',
        'IN_KITCHEN',
        new Date(),
        { kitchenStatus: 'IN_KITCHEN' },
        { status: 'IN_KITCHEN', kitchenStatus: 'IN_KITCHEN', barStatus: 'PLACED' }
      )
    ).rejects.toMatchObject({ code: 'ORDER_STATUS_CONFLICT' });

    await expect(
      (orderRepo as any).cancel(tenantId, 'ord-inmem', new Date(), {
        status: 'IN_KITCHEN',
        kitchenStatus: 'IN_KITCHEN',
        barStatus: 'PLACED',
      })
    ).rejects.toMatchObject({ code: 'ORDER_STATUS_CONFLICT' });

    const history = await orderRepo.getOrderHistory(tenantId, 'ord-inmem');
    expect(history).toHaveLength(0);
    const unchanged = await orderRepo.findById(tenantId, 'ord-inmem');
    expect(unchanged?.status).toBe('PLACED');
  });

  test('ConfirmCheckout anuncia como cancelados solo los pedidos que devolvio cancelForCheckout', async () => {
    await orderRepo.save(
      tenantId,
      makeMixedOrder('ord-delivered-race', {
        status: 'READY',
        kitchenStatus: 'READY',
        barStatus: 'READY',
        destinationStatus: { kitchen: 'READY', bar: 'READY' },
        total: 40,
      })
    );
    await orderRepo.save(
      tenantId,
      makeBarOnlyOrder('ord-still-pending', {
        status: 'PLACED',
        barStatus: 'PLACED',
        total: 15,
      })
    );

    const origCancelForCheckout = orderRepo.cancelForCheckout.bind(orderRepo);
    jest
      .spyOn(orderRepo, 'cancelForCheckout')
      .mockImplementation(async (tId: string, orderIds: string[], at: Date) => {
        // Simula que ord-delivered-race pasó a DELIVERED antes del bloqueo en cancelForCheckout
        await (orderRepo as any).updateStatus(tId, 'ord-delivered-race', 'DELIVERED', at, {
          kitchenStatus: 'DELIVERED',
          barStatus: 'DELIVERED',
        });
        return origCancelForCheckout(tId, orderIds, at);
      });

    const result = await checkoutUseCases.confirmCheckout.execute({
      tenantId,
      sessionId,
      tableId,
      method: 'CASH',
      recordedBy: 'admin-1',
      role: 'admin',
      closePendingOrders: true,
    });

    expect(result.payment.amount).toBe(55);
    const cancelledEvents = eventPublisher.orderEvents.filter(
      (e) => e.event.type === 'order.status-changed'
    );
    expect(cancelledEvents).toHaveLength(1);
    expect(cancelledEvents[0].event.order.id).toBe('ord-still-pending');
    expect(cancelledEvents[0].event.order.status).toBe('CANCELLED');
  });

  test('F: pedido solo de barra rechaza IN_KITCHEN para destination kitchen con 409 sin guardar nada, y luego barra avanza hasta DELIVERED', async () => {
    await orderRepo.save(
      tenantId,
      makeBarOnlyOrder('ord-f-bar-only', {
        status: 'PLACED',
        barStatus: 'PLACED',
        kitchenStatus: undefined,
        destinationStatus: { bar: 'PLACED' },
      })
    );

    // 1. Caso de uso lanza InvalidStatusTransitionError
    await expect(
      orderUseCases.updateOrderStatus.execute({
        tenantId,
        orderId: 'ord-f-bar-only',
        status: 'IN_KITCHEN',
        destination: 'kitchen',
      })
    ).rejects.toThrow(InvalidStatusTransitionError);

    // 2. Ruta HTTP responde 409 INVALID_STATUS_TRANSITION sin guardar nada ni emitir eventos
    const res = await request(app)
      .patch('/orders/ord-f-bar-only/status')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({ status: 'IN_KITCHEN', destination: 'kitchen' });

    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('INVALID_STATUS_TRANSITION');
    expect(eventPublisher.orderEvents).toHaveLength(0);

    const unchanged = await orderRepo.findById(tenantId, 'ord-f-bar-only');
    expect(unchanged?.kitchenStatus ?? null).toBeNull();
    expect(unchanged?.status).toBe('PLACED');
    expect(unchanged?.barStatus).toBe('PLACED');

    // 3. Barra avanza IN_KITCHEN -> READY -> DELIVERED y el estado general tambien llega a DELIVERED
    const inKitchen = await orderUseCases.updateOrderStatus.execute({
      tenantId,
      orderId: 'ord-f-bar-only',
      status: 'IN_KITCHEN',
      destination: 'bar',
    });
    expect(inKitchen.barStatus).toBe('IN_KITCHEN');
    expect(inKitchen.kitchenStatus ?? null).toBeNull();
    expect(inKitchen.status).toBe('IN_KITCHEN');

    const ready = await orderUseCases.updateOrderStatus.execute({
      tenantId,
      orderId: 'ord-f-bar-only',
      status: 'READY',
      destination: 'bar',
    });
    expect(ready.barStatus).toBe('READY');
    expect(ready.kitchenStatus ?? null).toBeNull();
    expect(ready.status).toBe('READY');

    const delivered = await orderUseCases.updateOrderStatus.execute({
      tenantId,
      orderId: 'ord-f-bar-only',
      status: 'DELIVERED',
      destination: 'bar',
    });
    expect(delivered.barStatus).toBe('DELIVERED');
    expect(delivered.kitchenStatus ?? null).toBeNull();
    expect(delivered.status).toBe('DELIVERED');
  });
});
