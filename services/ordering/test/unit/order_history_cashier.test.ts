import { OrderUseCases } from '../../src/application/OrderUseCases';
import {
  InMemoryCartRepository,
  InMemoryCatalogValidationAdapter,
  InMemoryEventPublisher,
  InMemoryIdentitySettingsAdapter,
  InMemoryOrderRepository,
  InMemoryPaymentRepository,
  InMemorySessionServiceAdapter,
} from '../../src/infrastructure/fakes/InMemoryOrderingAdapters';
import { ForbiddenError, OrderNotFoundError } from '../../src/domain/errors';
import { OrderDTO } from '@packages/shared-types';

describe('OrderUseCases.getOrderHistory — rol cashier y aislamiento multi-tenant', () => {
  const tenantId = 't-cashier-hist';
  const otherTenantId = 't-other-tenant';
  const sessionId = 's-table-1';
  const otherSessionId = 's-table-2';
  const tableId = 'mesa-1';
  const orderId = 'ord-cashier-hist-1';

  let orderRepo: InMemoryOrderRepository;
  let orderUseCases: OrderUseCases;

  function makeOrder(id: string): OrderDTO {
    return {
      id,
      tenantId,
      sessionId,
      tableId,
      status: 'PLACED',
      kitchenStatus: 'PLACED',
      destinationStatus: { kitchen: 'PLACED' },
      total: 25,
      items: [
        {
          id: `${id}-it-1`,
          productId: 'p-1',
          productName: 'Burger',
          unitPrice: 25,
          quantity: 1,
          destination: 'kitchen',
          modifiers: [],
        },
      ],
      createdAt: new Date().toISOString(),
    };
  }

  beforeEach(async () => {
    const cartRepo = new InMemoryCartRepository();
    orderRepo = new InMemoryOrderRepository();
    const paymentRepo = new InMemoryPaymentRepository();
    const eventPublisher = new InMemoryEventPublisher();
    const catalogValidation = new InMemoryCatalogValidationAdapter();
    const sessionService = new InMemorySessionServiceAdapter({ autoCreateActive: false });
    sessionService.setSession({
      tenantId,
      sessionId,
      tableId,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
    const identitySettings = new InMemoryIdentitySettingsAdapter();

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

    await orderRepo.save(tenantId, makeOrder(orderId));
    await orderUseCases.updateOrderStatus.execute({
      tenantId,
      orderId,
      status: 'IN_KITCHEN',
    });
  });

  test('1. cashier lee el historial de una orden en su propio tenant y recibe los eventos', async () => {
    const history = await orderUseCases.getOrderHistory.execute({
      tenantId,
      orderId,
      requester: {
        role: 'cashier',
      },
    });

    expect(history).toHaveLength(1);
    expect(history[0].orderId).toBe(orderId);
    expect(history[0].fromStatus).toBe('PLACED');
    expect(history[0].toStatus).toBe('IN_KITCHEN');
  });

  test('2. cashier solicita la misma orden con otro tenantId -> recibe OrderNotFoundError sin filtrar eventos', async () => {
    await expect(
      orderUseCases.getOrderHistory.execute({
        tenantId: otherTenantId,
        orderId,
        requester: {
          role: 'cashier',
        },
      })
    ).rejects.toThrow(OrderNotFoundError);
  });

  test('3. guest de otra mesa sigue recibiendo ForbiddenError', async () => {
    await expect(
      orderUseCases.getOrderHistory.execute({
        tenantId,
        orderId,
        requester: {
          role: 'guest',
          sessionId: otherSessionId,
        },
      })
    ).rejects.toThrow(ForbiddenError);
  });
});
