import request from 'supertest';
import { createOrderingApp } from '../../src/app';
import { dayRangeInTimeZone } from '../../src/domain/salesSummary';
import { SalesReportPort } from '../../src/application/ports/SalesReportPort';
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

describe('GET /reports/sales/today (unit HTTP)', () => {
  const INTERNAL_TOKEN = 'test-internal-secret-reports';
  const originalInternalSecret = process.env.INTERNAL_SHARED_SECRET;

  let sumPaymentsBetween: jest.Mock<
    Promise<{ total: string; tickets: number }>,
    [string, Date, Date]
  >;
  let app: ReturnType<typeof createOrderingApp>;

  beforeAll(() => {
    process.env.INTERNAL_SHARED_SECRET = INTERNAL_TOKEN;
  });

  afterAll(() => {
    if (originalInternalSecret === undefined) {
      delete process.env.INTERNAL_SHARED_SECRET;
    } else {
      process.env.INTERNAL_SHARED_SECRET = originalInternalSecret;
    }
  });

  beforeEach(() => {
    sumPaymentsBetween = jest.fn().mockResolvedValue({ total: '25.50', tickets: 2 });
    const salesReportRepo: SalesReportPort = {
      sumPaymentsBetween,
    };

    app = createOrderingApp({
      cartRepo: new InMemoryCartRepository(),
      orderRepo: new InMemoryOrderRepository(),
      paymentRepo: new InMemoryPaymentRepository(),
      serviceCallRepo: new InMemoryServiceCallRepository(),
      eventPublisher: new InMemoryEventPublisher(),
      catalogValidation: new InMemoryCatalogValidationAdapter(),
      sessionService: new InMemorySessionServiceAdapter(),
      identitySettings: new InMemoryIdentitySettingsAdapter(),
      salesReportRepo,
      restaurantTimezone: 'America/Bogota',
    });
  });

  test.each(['admin', 'MANAGER'])(
    'permite rol %s y retorna { total, tickets, averageTicket }',
    async (role) => {
      const res = await request(app)
        .get('/reports/sales/today')
        .set('x-internal-token', INTERNAL_TOKEN)
        .set('x-tenant-id', 'tenant-1')
        .set('x-user-id', 'user-1')
        .set('x-user-role', role);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        total: '25.50',
        tickets: 2,
        averageTicket: '12.75',
      });
      expect(sumPaymentsBetween).toHaveBeenCalledTimes(1);
      expect(sumPaymentsBetween.mock.calls[0][0]).toBe('tenant-1');
    }
  );

  test.each(['waiter', 'cashier', 'monitor', 'staff'])(
    'deniega rol %s con 403 FORBIDDEN sin llamar al puerto',
    async (role) => {
      const res = await request(app)
        .get('/reports/sales/today')
        .set('x-internal-token', INTERNAL_TOKEN)
        .set('x-tenant-id', 'tenant-1')
        .set('x-user-id', 'user-1')
        .set('x-user-role', role);

      expect(res.status).toBe(403);
      expect(res.body.error?.code).toBe('FORBIDDEN');
      expect(sumPaymentsBetween).not.toHaveBeenCalled();
    }
  );

  test('deniega petición sin rol con 403 FORBIDDEN sin llamar al puerto', async () => {
    const res = await request(app)
      .get('/reports/sales/today')
      .set('x-internal-token', INTERNAL_TOKEN)
      .set('x-tenant-id', 'tenant-1')
      .set('x-user-id', 'user-1');

    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe('FORBIDDEN');
    expect(sumPaymentsBetween).not.toHaveBeenCalled();
  });

  test('retorna 401 TENANT_REQUIRED si falta x-tenant-id', async () => {
    const res = await request(app)
      .get('/reports/sales/today')
      .set('x-internal-token', INTERNAL_TOKEN)
      .set('x-user-id', 'user-1')
      .set('x-user-role', 'admin');

    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('TENANT_REQUIRED');
    expect(sumPaymentsBetween).not.toHaveBeenCalled();
  });

  test('ignora ?tz=Asia/Tokyo y consulta el rango de America/Bogota', async () => {
    const now = new Date();
    const expectedBogota = dayRangeInTimeZone('America/Bogota', now);
    const tokyoRange = dayRangeInTimeZone('Asia/Tokyo', now);

    const res = await request(app)
      .get('/reports/sales/today?tz=Asia/Tokyo')
      .set('x-internal-token', INTERNAL_TOKEN)
      .set('x-tenant-id', 'tenant-1')
      .set('x-user-id', 'user-1')
      .set('x-user-role', 'admin');

    expect(res.status).toBe(200);
    expect(sumPaymentsBetween).toHaveBeenCalledTimes(1);
    const [, calledFrom, calledTo] = sumPaymentsBetween.mock.calls[0];
    expect(calledFrom.toISOString()).toBe(expectedBogota.from.toISOString());
    expect(calledTo.toISOString()).toBe(expectedBogota.to.toISOString());
    expect(calledFrom.toISOString()).not.toBe(tokyoRange.from.toISOString());
  });
});
