import request from 'supertest';
import { createSessionApp } from '../../src/app';
import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryZoneRepository,
  InMemoryReservationRepository,
} from '../../src/infrastructure/fakes/InMemorySessionAdapters';

jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

describe('Reservation timezone (America/Bogota)', () => {
  const tenantId = 'tenant-tz-test';

  function createTestEnv(nowIso: string) {
    const sessionRepo = new InMemoryTableSessionRepository();
    const zoneRepo = new InMemoryZoneRepository();
    const reservationRepo = new InMemoryReservationRepository();
    const tableRepo = new InMemoryTableRepository(sessionRepo);
    tableRepo.tables = [];

    zoneRepo.zones.push({
      id: 'zone-1',
      tenantId,
      name: 'Salón Principal',
      sortOrder: 1,
    });

    const deps = {
      tableRepo,
      sessionRepo,
      zoneRepo,
      reservationRepo,
      now: () => new Date(nowIso),
    };
    const app = createSessionApp(deps);

    return { app, tableRepo, sessionRepo, zoneRepo, reservationRepo };
  }

  async function seedTableWithReservation(
    env: ReturnType<typeof createTestEnv>,
    reservedFor: string,
    tableId = 'tb-tz-1'
  ) {
    await env.tableRepo.save(tenantId, {
      tableId,
      tenantId,
      label: 'Mesa TZ',
      status: 'AVAILABLE',
      capacity: 4,
      zoneId: 'zone-1',
      qrKey: `qr-${tableId}`,
      createdAt: '2026-06-15T12:00:00.000Z',
    });

    const res = await request(env.app)
      .post('/reservations')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({
        tableId,
        customerName: 'Cliente TZ',
        phone: '3001234567',
        partySize: 2,
        reservedFor,
      });
    expect(res.status).toBe(201);
    return res.body;
  }

  async function getTableStatus(app: ReturnType<typeof createSessionApp>, tableId = 'tb-tz-1') {
    const res = await request(app)
      .get('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff');
    expect(res.status).toBe(200);
    const found = res.body.find((t: { tableId: string }) => t.tableId === tableId);
    expect(found).toBeDefined();
    return found.status;
  }

  test('A: 15:00 Bogota con reserva a las 20:00 del mismo dia -> RESERVED', async () => {
    // 15:00 Bogota (2026-06-15) = 2026-06-15T20:00:00.000Z
    // 20:00 Bogota (2026-06-15) = 2026-06-16T01:00:00.000Z
    const env = createTestEnv('2026-06-15T20:00:00.000Z');
    await seedTableWithReservation(env, '2026-06-16T01:00:00.000Z');

    const status = await getTableStatus(env.app);
    expect(status).toBe('RESERVED');
  });

  test('B1 (medianoche local): 23:50 Bogota con reserva 00:10 del dia siguiente -> AVAILABLE', async () => {
    // 23:50 Bogota (2026-06-15) = 2026-06-16T04:50:00.000Z
    // 00:10 Bogota (2026-06-16) = 2026-06-16T05:10:00.000Z
    const env = createTestEnv('2026-06-16T04:50:00.000Z');
    await seedTableWithReservation(env, '2026-06-16T05:10:00.000Z');

    const status = await getTableStatus(env.app);
    expect(status).toBe('AVAILABLE');
  });

  test('B2 (medianoche local): 00:05 Bogota con reserva 00:10 del mismo dia -> RESERVED', async () => {
    // 00:05 Bogota (2026-06-16) = 2026-06-16T05:05:00.000Z
    // 00:10 Bogota (2026-06-16) = 2026-06-16T05:10:00.000Z
    const env = createTestEnv('2026-06-16T05:05:00.000Z');
    await seedTableWithReservation(env, '2026-06-16T05:10:00.000Z');

    const status = await getTableStatus(env.app);
    expect(status).toBe('RESERVED');
  });

  test('C1 (medianoche UTC): 18:55 y 19:05 Bogota con reserva 20:00 de ese dia -> RESERVED', async () => {
    // 18:55 Bogota (2026-06-15) = 2026-06-15T23:55:00.000Z
    const envBefore = createTestEnv('2026-06-15T23:55:00.000Z');
    await seedTableWithReservation(envBefore, '2026-06-16T01:00:00.000Z');
    expect(await getTableStatus(envBefore.app)).toBe('RESERVED');

    // 19:05 Bogota (2026-06-15) = 2026-06-16T00:05:00.000Z
    const envAfter = createTestEnv('2026-06-16T00:05:00.000Z');
    await seedTableWithReservation(envAfter, '2026-06-16T01:00:00.000Z');
    expect(await getTableStatus(envAfter.app)).toBe('RESERVED');
  });

  test('C2 (medianoche UTC): 19:05 Bogota con reserva 15:00 del dia siguiente -> AVAILABLE aunque sea mismo dia UTC', async () => {
    // 19:05 Bogota (2026-06-15) = 2026-06-16T00:05:00.000Z
    // 15:00 Bogota (2026-06-16) = 2026-06-16T20:00:00.000Z
    const env = createTestEnv('2026-06-16T00:05:00.000Z');
    await seedTableWithReservation(env, '2026-06-16T20:00:00.000Z');

    const status = await getTableStatus(env.app);
    expect(status).toBe('AVAILABLE');
  });

  test('D: GET /reservations?date=2026-06-15 encuentra reserva de las 20:00 Bogota (2026-06-16T01:00:00.000Z) y NO por 2026-06-16', async () => {
    const env = createTestEnv('2026-06-15T20:00:00.000Z');
    const created = await seedTableWithReservation(env, '2026-06-16T01:00:00.000Z');

    const resLocalDay = await request(env.app)
      .get('/reservations?date=2026-06-15')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff');
    expect(resLocalDay.status).toBe(200);
    expect(resLocalDay.body).toHaveLength(1);
    expect(resLocalDay.body[0].id).toBe(created.id);

    const resNextUtcDay = await request(env.app)
      .get('/reservations?date=2026-06-16')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff');
    expect(resNextUtcDay.status).toBe(200);
    expect(resNextUtcDay.body).toHaveLength(0);
  });

  describe('Config RESTAURANT_TIMEZONE validation', () => {
    const originalTz = process.env.RESTAURANT_TIMEZONE;

    afterEach(() => {
      if (originalTz !== undefined) {
        process.env.RESTAURANT_TIMEZONE = originalTz;
      } else {
        delete process.env.RESTAURANT_TIMEZONE;
      }
    });

    test('Config: RESTAURANT_TIMEZONE invalida lanza Error nombrando RESTAURANT_TIMEZONE', () => {
      process.env.RESTAURANT_TIMEZONE = 'Mars/Olympus';
      expect(() => {
        jest.isolateModules(() => {
          require('../../src/config');
        });
      }).toThrow(/RESTAURANT_TIMEZONE/);
    });

    test('Config: RESTAURANT_TIMEZONE vacia tras trim lanza Error nombrando RESTAURANT_TIMEZONE', () => {
      process.env.RESTAURANT_TIMEZONE = '   ';
      expect(() => {
        jest.isolateModules(() => {
          require('../../src/config');
        });
      }).toThrow(/RESTAURANT_TIMEZONE/);
    });

    test('Config: RESTAURANT_TIMEZONE usa America/Bogota por defecto', () => {
      delete process.env.RESTAURANT_TIMEZONE;
      jest.isolateModules(() => {
        const { config } = require('../../src/config');
        expect(config.RESTAURANT_TIMEZONE).toBe('America/Bogota');
      });
    });
  });
});
