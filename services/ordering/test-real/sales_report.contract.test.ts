import { Prisma } from '@prisma/client';
import {
  ensureContractEnv,
  getTestPrisma,
  disconnectTestInfra,
  internalRequest,
} from './contract-helper';
import { createOrderingApp } from '../src/app';
import { GetTodaySales } from '../src/application/GetTodaySales';
import { PrismaSalesReportRepository } from '../src/infrastructure/prisma/PrismaSalesReportRepository';
import {
  InMemoryCartRepository,
  InMemoryCatalogValidationAdapter,
  InMemoryEventPublisher,
  InMemoryIdentitySettingsAdapter,
  InMemoryOrderRepository,
  InMemoryPaymentRepository,
  InMemoryServiceCallRepository,
  InMemorySessionServiceAdapter,
} from '../src/infrastructure/fakes/InMemoryOrderingAdapters';

describe('Contract - Sales Report (GET /reports/sales/today + PrismaSalesReportRepository)', () => {
  const tenantA = 'tenant-sales-contract-a';
  const tenantB = 'tenant-sales-contract-b';
  const tenantHttp = 'tenant-sales-contract-http';
  const tenantEmpty = 'tenant-sales-contract-empty';
  const testTenants = [tenantA, tenantB, tenantHttp, tenantEmpty];

  let app: ReturnType<typeof createOrderingApp>;

  beforeAll(async () => {
    await ensureContractEnv();
    const prisma = getTestPrisma();

    await prisma.payment.deleteMany({
      where: { tenantId: { in: testTenants } },
    });

    app = createOrderingApp({
      prisma,
      cartRepo: new InMemoryCartRepository(),
      orderRepo: new InMemoryOrderRepository(),
      paymentRepo: new InMemoryPaymentRepository(),
      serviceCallRepo: new InMemoryServiceCallRepository(),
      eventPublisher: new InMemoryEventPublisher(),
      catalogValidation: new InMemoryCatalogValidationAdapter(),
      sessionService: new InMemorySessionServiceAdapter(),
      identitySettings: new InMemoryIdentitySettingsAdapter(),
      restaurantTimezone: 'America/Bogota',
    });
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.payment.deleteMany({
      where: { tenantId: { in: testTenants } },
    });
    await disconnectTestInfra();
  });

  test('respeta límites exactos del día en America/Bogota y aislamiento por tenant', async () => {
    const prisma = getTestPrisma();
    const repo = new PrismaSalesReportRepository(prisma);
    const useCase = new GetTodaySales(repo, 'America/Bogota');
    const now = new Date('2026-12-05T04:30:00.000Z');

    await prisma.payment.createMany({
      data: [
        // Inside [2026-12-04T05:00:00.000Z, 2026-12-05T05:00:00.000Z)
        {
          tenantId: tenantA,
          sessionId: 'sess-a-start',
          tableId: 'table-1',
          amount: new Prisma.Decimal('0.10'),
          method: 'CASH',
          ordersCount: 1,
          recordedBy: 'staff-1',
          createdAt: new Date('2026-12-04T05:00:00.000Z'),
        },
        {
          tenantId: tenantA,
          sessionId: 'sess-a-end',
          tableId: 'table-1',
          amount: new Prisma.Decimal('0.20'),
          method: 'CARD',
          ordersCount: 1,
          recordedBy: 'staff-1',
          createdAt: new Date('2026-12-05T04:59:59.999Z'),
        },
        {
          tenantId: tenantA,
          sessionId: 'sess-a-mid',
          tableId: 'table-2',
          amount: new Prisma.Decimal('10.00'),
          method: 'CASH',
          ordersCount: 2,
          recordedBy: 'staff-1',
          createdAt: new Date('2026-12-04T18:00:00.000Z'),
        },
        // Outside boundaries
        {
          tenantId: tenantA,
          sessionId: 'sess-a-before',
          tableId: 'table-1',
          amount: new Prisma.Decimal('99.00'),
          method: 'CASH',
          ordersCount: 1,
          recordedBy: 'staff-1',
          createdAt: new Date('2026-12-04T04:59:59.999Z'),
        },
        {
          tenantId: tenantA,
          sessionId: 'sess-a-after',
          tableId: 'table-1',
          amount: new Prisma.Decimal('50.00'),
          method: 'CARD',
          ordersCount: 1,
          recordedBy: 'staff-1',
          createdAt: new Date('2026-12-05T05:00:00.000Z'),
        },
        // Tenant B same day
        {
          tenantId: tenantB,
          sessionId: 'sess-b-mid',
          tableId: 'table-9',
          amount: new Prisma.Decimal('40.00'),
          method: 'CARD',
          ordersCount: 1,
          recordedBy: 'staff-2',
          createdAt: new Date('2026-12-04T18:00:00.000Z'),
        },
      ],
    });

    const summaryA = await useCase.execute(tenantA, now);
    expect(summaryA).toEqual({
      total: '10.30',
      tickets: 3,
      averageTicket: '3.43',
    });

    const summaryB = await useCase.execute(tenantB, now);
    expect(summaryB).toEqual({
      total: '40.00',
      tickets: 1,
      averageTicket: '40.00',
    });
  });

  test('HTTP GET /reports/sales/today retorna sumas exactas para admin, 403 para cashier y ceros para tenant sin pagos', async () => {
    const prisma = getTestPrisma();
    const now = new Date();

    await prisma.payment.createMany({
      data: [
        {
          tenantId: tenantHttp,
          sessionId: 'sess-http-1',
          tableId: 'table-1',
          amount: new Prisma.Decimal('12.50'),
          method: 'CASH',
          ordersCount: 1,
          recordedBy: 'admin-1',
          createdAt: now,
        },
        {
          tenantId: tenantHttp,
          sessionId: 'sess-http-2',
          tableId: 'table-2',
          amount: new Prisma.Decimal('7.50'),
          method: 'CARD',
          ordersCount: 2,
          recordedBy: 'admin-1',
          createdAt: now,
        },
      ],
    });

    const adminRes = await internalRequest(app)
      .get('/reports/sales/today')
      .set('x-tenant-id', tenantHttp)
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'admin');

    expect(adminRes.status).toBe(200);
    expect(adminRes.body).toEqual({
      total: '20.00',
      tickets: 2,
      averageTicket: '10.00',
    });

    const cashierRes = await internalRequest(app)
      .get('/reports/sales/today')
      .set('x-tenant-id', tenantHttp)
      .set('x-user-id', 'cashier-1')
      .set('x-user-role', 'cashier');

    expect(cashierRes.status).toBe(403);
    expect(cashierRes.body.error?.code).toBe('FORBIDDEN');

    const emptyRes = await internalRequest(app)
      .get('/reports/sales/today')
      .set('x-tenant-id', tenantEmpty)
      .set('x-user-id', 'admin-2')
      .set('x-user-role', 'admin');

    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body).toEqual({
      total: '0.00',
      tickets: 0,
      averageTicket: '0.00',
    });
  });
});
