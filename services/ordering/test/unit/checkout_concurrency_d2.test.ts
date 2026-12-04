import { OrderUseCases } from '../../src/application/OrderUseCases';
import { CheckoutUseCases } from '../../src/application/CheckoutUseCases';
import {
  InMemoryCartRepository,
  InMemoryCatalogValidationAdapter,
  InMemoryEventPublisher,
  InMemoryOrderRepository,
  InMemoryPaymentRepository,
  InMemoryServiceCallRepository,
  InMemorySessionServiceAdapter,
} from '../../src/infrastructure/fakes/InMemoryOrderingAdapters';
import { InMemoryTransactionCoordinator } from '../../src/infrastructure/fakes/InMemoryTransactionCoordinator';
import { OrdersNotDeliveredError, SessionNotActiveError } from '../../src/domain/errors';
import { CatalogValidationPort, InvoiceProvider, OrderDTO } from '@packages/shared-types';

describe('U6 — ConfirmCheckout + Order concurrency (D2 inside lock + DIAN outside lock)', () => {
  const tenantId = 't-conc-d2';
  const sessionId = 's-conc-d2';
  const tableId = 'mesa-7';

  let cartRepo: InMemoryCartRepository;
  let orderRepo: InMemoryOrderRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let serviceCallRepo: InMemoryServiceCallRepository;
  let eventPublisher: InMemoryEventPublisher;
  let sessionService: InMemorySessionServiceAdapter;
  let txCoordinator: InMemoryTransactionCoordinator;

  beforeEach(() => {
    cartRepo = new InMemoryCartRepository();
    orderRepo = new InMemoryOrderRepository();
    paymentRepo = new InMemoryPaymentRepository();
    serviceCallRepo = new InMemoryServiceCallRepository();
    eventPublisher = new InMemoryEventPublisher();
    sessionService = new InMemorySessionServiceAdapter({ autoCreateActive: false });
    sessionService.setSession({
      tenantId,
      sessionId,
      tableId,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
    txCoordinator = new InMemoryTransactionCoordinator();
  });

  test('orden iniciada concurrentemente cuando checkout gana el lock -> confirmOrder falla con 409 SESSION_NOT_ACTIVE y no queda viva en KDS', async () => {
    await orderRepo.save(tenantId, {
      id: 'ord-delivered-1',
      tenantId,
      sessionId,
      tableId,
      status: 'DELIVERED',
      kitchenStatus: 'DELIVERED',
      total: 30,
      items: [],
      createdAt: new Date().toISOString(),
    });

    await cartRepo.upsertItem(
      tenantId,
      sessionId,
      {
        cartItemId: 'ci-new',
        productId: 'p-1',
        productName: 'Pizza',
        unitPrice: 20,
        modifiers: [],
        quantity: 1,
        lineTotal: 20,
        addedAt: new Date().toISOString(),
      },
      3600
    );

    let enteredCatalog!: () => void;
    const catalogEnteredPromise = new Promise<void>((resolve) => {
      enteredCatalog = resolve;
    });
    let releaseCatalog!: () => void;
    const catalogBarrier = new Promise<void>((resolve) => {
      releaseCatalog = resolve;
    });

    const slowCatalog: CatalogValidationPort = {
      getOrderableProducts: async (_t, ids) => {
        enteredCatalog();
        await catalogBarrier;
        return ids.map((id) => ({
          productId: id,
          name: 'Pizza',
          price: 20,
          isAvailable: true,
          destination: 'kitchen' as const,
          modifierGroups: [],
        }));
      },
    };

    const orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      slowCatalog,
      eventPublisher,
      paymentRepo,
      sessionService,
      txCoordinator
    );
    const checkoutUseCases = new CheckoutUseCases(
      orderRepo,
      paymentRepo,
      sessionService,
      cartRepo,
      serviceCallRepo,
      eventPublisher,
      { txCoordinator }
    );

    const orderPromise = orderUseCases.confirmOrder.execute({
      tenantId,
      sessionId,
      tableId,
    });
    await catalogEnteredPromise;

    const checkoutRes = await checkoutUseCases.confirmCheckout.execute({
      tenantId,
      sessionId,
      tableId,
      method: 'CASH',
      recordedBy: 'cashier-1',
      role: 'cashier',
    });
    expect(checkoutRes.payment.amount).toBe(30);

    releaseCatalog();
    await expect(orderPromise).rejects.toThrow(SessionNotActiveError);

    const ordersAfter = await orderRepo.listBySession(tenantId, sessionId);
    expect(ordersAfter).toHaveLength(1);
    expect(ordersAfter[0].id).toBe('ord-delivered-1');
  });

  test('orden creada concurrentemente mientras checkout espera entrar al lock -> sin flag da 409 ORDERS_NOT_DELIVERED; con closePendingOrders=true (ADMIN) cancela en misma tx sin quedar viva en KDS', async () => {
    await orderRepo.save(tenantId, {
      id: 'ord-delivered-base',
      tenantId,
      sessionId,
      tableId,
      status: 'DELIVERED',
      kitchenStatus: 'DELIVERED',
      total: 30,
      items: [],
      createdAt: new Date().toISOString(),
    });

    await cartRepo.upsertItem(
      tenantId,
      sessionId,
      {
        cartItemId: 'ci-concurrent',
        productId: 'p-bar',
        productName: 'Limonada',
        unitPrice: 12,
        modifiers: [],
        quantity: 1,
        lineTotal: 12,
        addedAt: new Date().toISOString(),
      },
      3600
    );

    const catalogValidation = new InMemoryCatalogValidationAdapter();
    catalogValidation.products = [
      {
        productId: 'p-bar',
        name: 'Limonada',
        price: 12,
        isAvailable: true,
        destination: 'bar',
        modifierGroups: [],
      },
    ];

    let enteredGetSession!: () => void;
    const getSessionPromise = new Promise<void>((resolve) => {
      enteredGetSession = resolve;
    });
    let releaseGetSession!: () => void;
    const getSessionBarrier = new Promise<void>((resolve) => {
      releaseGetSession = resolve;
    });

    let pauseOnce = true;
    const origGetSession = sessionService.getSession.bind(sessionService);
    const pausingSessionService = {
      closeSession: sessionService.closeSession.bind(sessionService),
      getSession: async (t: string, s: string) => {
        const res = await origGetSession(t, s);
        if (pauseOnce) {
          pauseOnce = false;
          enteredGetSession();
          await getSessionBarrier;
        }
        return res;
      },
    };

    const orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      catalogValidation,
      eventPublisher,
      paymentRepo,
      sessionService,
      txCoordinator
    );
    const checkoutUseCases = new CheckoutUseCases(
      orderRepo,
      paymentRepo,
      pausingSessionService,
      cartRepo,
      serviceCallRepo,
      eventPublisher,
      { txCoordinator }
    );

    // 1. Checkout inicia sin closePendingOrders y pausa en guardCheckoutSession
    const checkout1Promise = checkoutUseCases.confirmCheckout.execute({
      tenantId,
      sessionId,
      tableId,
      method: 'CASH',
      recordedBy: 'cashier-1',
      role: 'cashier',
    });
    await getSessionPromise;

    // 2. Concurrentemente, una orden nueva entra y se guarda en PLACED (barStatus = PLACED)
    const concurrentOrder = await orderUseCases.confirmOrder.execute({
      tenantId,
      sessionId,
      tableId,
    });
    expect(concurrentOrder.status).toBe('PLACED');
    expect(concurrentOrder.barStatus).toBe('PLACED');

    // 3. Checkout entra al lock y lee las órdenes dentro de la tx -> debe rechazar 409 ORDERS_NOT_DELIVERED
    releaseGetSession();
    await expect(checkout1Promise).rejects.toThrow(OrdersNotDeliveredError);
    expect(paymentRepo.payments).toHaveLength(0);

    // 4. Admin reintenta con closePendingOrders: true -> cancela orden en misma tx y emite order.status-changed
    const checkout2Res = await checkoutUseCases.confirmCheckout.execute({
      tenantId,
      sessionId,
      tableId,
      method: 'CASH',
      recordedBy: 'admin-1',
      role: 'admin',
      closePendingOrders: true,
    });

    expect(checkout2Res.payment.amount).toBe(42); // 30 + 12
    const savedConcurrent = await orderRepo.findById(tenantId, concurrentOrder.id);
    expect(savedConcurrent?.status).toBe('CANCELLED');
    expect(savedConcurrent?.cancelReason).toBe('checkout');
    expect(savedConcurrent?.barStatus).toBe('CANCELLED');

    const statusChanged = eventPublisher.orderEvents.filter(
      (e) => e.event.type === 'order.status-changed' && e.event.order.id === concurrentOrder.id
    );
    expect(statusChanged).toHaveLength(1);
    expect(statusChanged[0].event.order.barStatus).toBe('CANCELLED');
  });

  test('DIAN invoice se emite FUERA del lock después del commit y actualiza invoiceStatus en Payment', async () => {
    const order: OrderDTO = {
      id: 'ord-dian-1',
      tenantId,
      sessionId,
      tableId,
      status: 'DELIVERED',
      kitchenStatus: 'DELIVERED',
      total: 50,
      items: [
        {
          id: 'it-1',
          productId: 'p-1',
          productName: 'Steak',
          unitPrice: 50,
          quantity: 1,
          modifiers: [],
        },
      ],
      createdAt: new Date().toISOString(),
    };
    await orderRepo.save(tenantId, order);

    let lockDepth = 0;
    let lockDepthDuringInvoice: number | null = null;
    let paymentSavedBeforeInvoice = false;

    const spyCoordinator = {
      runInSessionLock: async <T>(t: string, s: string, fn: (tx?: any) => Promise<T>): Promise<T> => {
        lockDepth++;
        try {
          return await txCoordinator.runInSessionLock(t, s, fn);
        } finally {
          lockDepth--;
        }
      },
    };

    const spyInvoiceProvider: InvoiceProvider = {
      issue: async () => {
        lockDepthDuringInvoice = lockDepth;
        const existing = await paymentRepo.findBySession(tenantId, sessionId);
        paymentSavedBeforeInvoice = Boolean(existing);
        return {
          status: 'issued',
          ref: 'MOCA-2026-001',
        };
      },
    };

    const checkoutUseCases = new CheckoutUseCases(
      orderRepo,
      paymentRepo,
      sessionService,
      cartRepo,
      serviceCallRepo,
      eventPublisher,
      {
        txCoordinator: spyCoordinator,
        invoiceProvider: spyInvoiceProvider,
      }
    );

    const result = await checkoutUseCases.confirmCheckout.execute({
      tenantId,
      sessionId,
      tableId,
      method: 'CARD',
      recordedBy: 'cashier-1',
      role: 'cashier',
      invoiceMode: 'dian',
    });

    expect(lockDepthDuringInvoice).toBe(0);
    expect(paymentSavedBeforeInvoice).toBe(true);
    expect(result.payment.invoiceStatus).toBe('issued');
    expect(result.payment.invoiceRef).toBe('MOCA-2026-001');

    const storedPayment = await paymentRepo.findBySession(tenantId, sessionId);
    expect(storedPayment?.invoiceStatus).toBe('issued');
    expect(storedPayment?.invoiceRef).toBe('MOCA-2026-001');

    expect(eventPublisher.checkoutCompletedEvents).toHaveLength(1);
    expect((eventPublisher.checkoutCompletedEvents[0].event as any).eventId).toBe(
      `checkout-completed:${tenantId}:${sessionId}:${result.payment.id}`
    );
    expect(eventPublisher.checkoutCompletedEvents[0].event.tableId).toBe(tableId);
  });
});
