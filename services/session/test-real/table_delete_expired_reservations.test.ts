import Redis from 'ioredis';
import request from 'supertest';
import { createSessionApp } from '../src/app';
import { RedisTableRepository } from '../src/infrastructure/redis/RedisTableRepository';
import { RedisTableSessionRepository } from '../src/infrastructure/redis/RedisTableSessionRepository';
import { RedisZoneRepository } from '../src/infrastructure/redis/RedisZoneRepository';
import { RedisReservationRepository } from '../src/infrastructure/redis/RedisReservationRepository';
import { RedisKeys } from '../src/infrastructure/redis/keys';

describe('Table Delete with Expired & Moved Reservations (Real Redis)', () => {
  let redis: Redis;
  let tableRepo: RedisTableRepository;
  let sessionRepo: RedisTableSessionRepository;
  let zoneRepo: RedisZoneRepository;
  let reservationRepo: RedisReservationRepository;
  let app: ReturnType<typeof createSessionApp>;

  const createdTenants: string[] = [];
  const createdTableIds: string[] = [];
  const createdReservationIds: string[] = [];

  function internalRequest() {
    const applySecret = (req: request.Test): request.Test => {
      const secret = process.env.INTERNAL_SHARED_SECRET;
      if (secret) {
        req.set('x-internal-token', secret);
      }
      return req;
    };
    return {
      get: (url: string) => applySecret(request(app).get(url)),
      post: (url: string) => applySecret(request(app).post(url)),
      patch: (url: string) => applySecret(request(app).patch(url)),
      delete: (url: string) => applySecret(request(app).delete(url)),
    };
  }

  function newTenant(label: string): string {
    const tenantId = `tenant-del-exp-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    createdTenants.push(tenantId);
    return tenantId;
  }

  async function setupZoneAndTable(tenantId: string, zoneName: string, tableLabel: string) {
    const zoneRes = await internalRequest()
      .post('/zones')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ name: zoneName, sortOrder: 1 });
    expect(zoneRes.status).toBe(201);

    const tableRes = await internalRequest()
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: tableLabel, zoneId: zoneRes.body.id });
    expect(tableRes.status).toBe(201);
    createdTableIds.push(tableRes.body.tableId);
    return tableRes.body as { tableId: string; label: string; zoneId: string };
  }

  async function createReservation(
    tenantId: string,
    tableId: string,
    reservedFor: string,
    customerName = 'Cliente Test'
  ) {
    const res = await internalRequest()
      .post('/reservations')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({
        tableId,
        customerName,
        phone: '3001112233',
        partySize: 2,
        reservedFor,
      });
    expect(res.status).toBe(201);
    createdReservationIds.push(res.body.id);
    return res.body as { id: string; tableId: string; status: string; reservedFor: string; createdAt: string };
  }

  beforeAll(async () => {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      throw new Error('Missing required env REDIS_URL for test:real (refusing to fall back to dev Redis)');
    }
    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    tableRepo = new RedisTableRepository(redis);
    sessionRepo = new RedisTableSessionRepository(redis);
    zoneRepo = new RedisZoneRepository(redis);
    reservationRepo = new RedisReservationRepository(redis);
    app = createSessionApp({
      redis,
      tableRepo,
      sessionRepo,
      zoneRepo,
      reservationRepo,
    });
  });

  afterAll(async () => {
    if (redis) {
      for (const tenantId of createdTenants) {
        const keys = await redis.keys(`*${tenantId}*`);
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      }
      if (createdReservationIds.length > 0) {
        await redis.del(...createdReservationIds.map((id) => RedisKeys.reservation(id)));
      }
      if (createdTableIds.length > 0) {
        await redis.del(...createdTableIds.map((id) => RedisKeys.tableReservations(id)));
      }
      try {
        await redis.quit();
      } catch {
        // ignore
      }
    }
  });

  test('Test A: active reservation from 3 hours ago allows deleting table (200) and marks expired reservation cancelled in Redis preserving fields & TTL', async () => {
    const tenantId = newTenant('a');
    const table = await setupZoneAndTable(tenantId, 'Zona A', 'Mesa Exp 3h');
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const reservation = await createReservation(tenantId, table.tableId, threeHoursAgo, 'Ana Expirada');

    const resKey = RedisKeys.reservation(reservation.id);
    await redis.expire(resKey, 7200);

    const delRes = await internalRequest()
      .delete(`/tables/${table.tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');

    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);

    const storedTable = await tableRepo.findById(tenantId, table.tableId);
    expect(storedTable?.status).toBe('deleted');

    const storedHash = await redis.hgetall(resKey);
    expect(storedHash.status).toBe('cancelled');
    expect(storedHash.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(storedHash.customerName).toBe('Ana Expirada');
    expect(storedHash.tableId).toBe(table.tableId);
    expect(storedHash.tenantId).toBe(tenantId);
    expect(storedHash.reservedFor).toBe(threeHoursAgo);

    const remainingTtl = await redis.ttl(resKey);
    expect(remainingTtl).toBeGreaterThan(0);
  });

  test('Test B: future reservation and active reservation from 1 hour ago return 409 TABLE_HAS_ACTIVE_RESERVATION and change nothing', async () => {
    const tenantId = newTenant('b');
    const futureTable = await setupZoneAndTable(tenantId, 'Zona B1', 'Mesa Futuro');
    const recentTable = await setupZoneAndTable(tenantId, 'Zona B2', 'Mesa 1h');

    const twoHoursFuture = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const oneHourAgo = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

    const futureRes = await createReservation(tenantId, futureTable.tableId, twoHoursFuture, 'Futuro');
    const recentRes = await createReservation(tenantId, recentTable.tableId, oneHourAgo, 'Reciente 1h');
    const expiredAlongsideRecent = await createReservation(tenantId, recentTable.tableId, threeHoursAgo, 'Expirada Junto');

    const delFuture = await internalRequest()
      .delete(`/tables/${futureTable.tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');
    expect(delFuture.status).toBe(409);
    expect(delFuture.body.error.code).toBe('TABLE_HAS_ACTIVE_RESERVATION');

    const futureTableAfter = await tableRepo.findById(tenantId, futureTable.tableId);
    expect(futureTableAfter?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, futureRes.id))?.status).toBe('active');

    const delRecent = await internalRequest()
      .delete(`/tables/${recentTable.tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');
    expect(delRecent.status).toBe(409);
    expect(delRecent.body.error.code).toBe('TABLE_HAS_ACTIVE_RESERVATION');

    const recentTableAfter = await tableRepo.findById(tenantId, recentTable.tableId);
    expect(recentTableAfter?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, recentRes.id))?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, expiredAlongsideRecent.id))?.status).toBe('active');
  });

  test('Test C: future reservation moved to table B (while still in table A index set) does NOT block deleting table A, but DOES block deleting table B', async () => {
    const tenantId = newTenant('c');
    const tableA = await setupZoneAndTable(tenantId, 'Zona C1', 'Mesa Origen A');
    const tableB = await setupZoneAndTable(tenantId, 'Zona C2', 'Mesa Destino B');

    const twoHoursFuture = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const res = await createReservation(tenantId, tableA.tableId, twoHoursFuture, 'Movida');

    // Move reservation from tableA to tableB via PATCH
    const patchRes = await internalRequest()
      .patch(`/reservations/${res.id}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({ tableId: tableB.tableId });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.tableId).toBe(tableB.tableId);

    // Ensure stale membership in table A's reservation set (or verify it exists)
    await redis.sadd(RedisKeys.tableReservations(tableA.tableId), res.id);
    const stillInOldSet = await redis.sismember(RedisKeys.tableReservations(tableA.tableId), res.id);
    expect(stillInOldSet).toBe(1);

    // Deleting old table A must succeed and must NOT cancel the moved reservation
    const delA = await internalRequest()
      .delete(`/tables/${tableA.tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');
    expect(delA.status).toBe(200);
    expect(delA.body.success).toBe(true);
    expect((await tableRepo.findById(tenantId, tableA.tableId))?.status).toBe('deleted');

    const resAfterDelA = await reservationRepo.findById(tenantId, res.id);
    expect(resAfterDelA?.status).toBe('active');
    expect(resAfterDelA?.tableId).toBe(tableB.tableId);

    // Deleting new table B must fail with 409 TABLE_HAS_ACTIVE_RESERVATION
    const delB = await internalRequest()
      .delete(`/tables/${tableB.tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');
    expect(delB.status).toBe(409);
    expect(delB.body.error.code).toBe('TABLE_HAS_ACTIVE_RESERVATION');
    expect((await tableRepo.findById(tenantId, tableB.tableId))?.status).toBe('active');
  });

  test('Test D: batch delete deletes only table with expired (>2h) reservation and cancels it, while blocking table with future reservation', async () => {
    const tenantId = newTenant('d');
    const blockedTable = await setupZoneAndTable(tenantId, 'Zona D1', 'Mesa Batch Bloqueada');
    const expiredTable = await setupZoneAndTable(tenantId, 'Zona D2', 'Mesa Batch Expirada');

    const twoHoursFuture = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

    const futureRes = await createReservation(tenantId, blockedTable.tableId, twoHoursFuture, 'Batch Futuro');
    const expiredRes = await createReservation(tenantId, expiredTable.tableId, threeHoursAgo, 'Batch Expirada');

    const batchRes = await internalRequest()
      .post('/tables/batch/delete')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ tableIds: [blockedTable.tableId, expiredTable.tableId] });

    expect(batchRes.status).toBe(200);
    expect(batchRes.body).toEqual({
      deleted: [expiredTable.tableId],
      failed: [{ tableId: blockedTable.tableId, code: 'TABLE_HAS_ACTIVE_RESERVATION' }],
    });

    expect((await tableRepo.findById(tenantId, blockedTable.tableId))?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, futureRes.id))?.status).toBe('active');

    expect((await tableRepo.findById(tenantId, expiredTable.tableId))?.status).toBe('deleted');
    const expiredAfter = await redis.hgetall(RedisKeys.reservation(expiredRes.id));
    expect(expiredAfter.status).toBe('cancelled');
    expect(expiredAfter.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});
