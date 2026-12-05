import request from 'supertest';
import { createSessionApp } from '../../src/app';
import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryZoneRepository,
  InMemoryReservationRepository,
} from '../../src/infrastructure/fakes/InMemorySessionAdapters';
import { LUA_SOFT_DELETE_MANY } from '../../src/infrastructure/redis/RedisTableRepository';

describe('Q4 Delete Rules (409 billRequested & active reservation) + Matrix Roles', () => {
  const tenantId = 'tenant-q4-del';

  function createApp() {
    const sessionRepo = new InMemoryTableSessionRepository();
    const zoneRepo = new InMemoryZoneRepository();
    const reservationRepo = new InMemoryReservationRepository();
    const tableRepo = new InMemoryTableRepository(sessionRepo);
    tableRepo.tables = [];

    zoneRepo.zones.push({
      id: 'zone-1',
      tenantId,
      name: 'Principal',
      sortOrder: 1,
    });

    const app = createSessionApp({
      tableRepo,
      sessionRepo,
      zoneRepo,
      reservationRepo,
    });

    return { app, tableRepo, sessionRepo, zoneRepo, reservationRepo };
  }

  test('DELETE /tables/:id rejects table with billRequested session -> 409 TABLE_HAS_ACTIVE_SESSION', async () => {
    const { app, tableRepo } = createApp();

    const createRes = await request(app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: 'Mesa BillReq', zoneId: 'zone-1' });
    expect(createRes.status).toBe(201);
    const tableId = createRes.body.tableId;

    const stored = await tableRepo.findById(tenantId, tableId);
    const openRes = await request(app)
      .post('/sessions/open')
      .send({ tenantId, tableId, qrKey: stored!.qrKey });
    expect(openRes.status).toBe(200);
    const sessionId = openRes.body.session.sessionId;

    const billRes = await request(app)
      .post(`/sessions/${sessionId}/bill-request`)
      .set('x-tenant-id', tenantId)
      .set('x-session-id', sessionId);
    expect(billRes.status).toBe(200);
    expect(billRes.body.status).toBe('billRequested');

    const delRes = await request(app)
      .delete(`/tables/${tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');

    expect(delRes.status).toBe(409);
    expect(delRes.body.error.code).toBe('TABLE_HAS_ACTIVE_SESSION');

    const stillAlive = await tableRepo.findById(tenantId, tableId);
    expect(stillAlive?.status).toBe('active');
  });

  test('DELETE /tables/:id rejects table with active reservation -> 409 TABLE_HAS_ACTIVE_RESERVATION; allows when cancelled or other tenant', async () => {
    const { app, tableRepo, reservationRepo } = createApp();

    const createRes = await request(app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: 'Mesa Reservada', zoneId: 'zone-1' });
    expect(createRes.status).toBe(201);
    const tableId = createRes.body.tableId;

    // Seed an active reservation for ANOTHER tenant with the same tableId (must NOT block this tenant)
    await reservationRepo.save('other-tenant', {
      id: 'res-other-tenant',
      tenantId: 'other-tenant',
      tableId,
      customerName: 'Otro',
      phone: '3000000000',
      partySize: 2,
      reservedFor: new Date(Date.now() + 3600_000).toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    // Active reservation for THIS tenant -> must block with 409
    const resCreate = await request(app)
      .post('/reservations')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({
        tableId,
        customerName: 'Ana',
        phone: '3001112233',
        partySize: 4,
        reservedFor: new Date(Date.now() + 2 * 3600_000).toISOString(),
      });
    expect(resCreate.status).toBe(201);

    const delBlocked = await request(app)
      .delete(`/tables/${tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');

    expect(delBlocked.status).toBe(409);
    expect(delBlocked.body.error.code).toBe('TABLE_HAS_ACTIVE_RESERVATION');

    // Cancel reservation -> delete now succeeds (soft delete)
    const cancelRes = await request(app)
      .patch(`/reservations/${resCreate.body.id}/cancel`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff');
    expect(cancelRes.status).toBe(200);

    const delOk = await request(app)
      .delete(`/tables/${tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');
    expect(delOk.status).toBe(200);
    expect(delOk.body.success).toBe(true);

    const deletedTable = await tableRepo.findById(tenantId, tableId);
    expect(deletedTable?.status).toBe('deleted');
  });

  test('POST /tables/batch/delete enforces billRequested and active reservation 409 rules per table', async () => {
    const { app, tableRepo } = createApp();

    const batchRes = await request(app)
      .post('/tables/batch')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ labels: ['Mesa Libre', 'Mesa Cuenta', 'Mesa Reserva'], zoneId: 'zone-1' });
    expect(batchRes.status).toBe(201);
    const [tFree, tBill, tRes] = batchRes.body.tables;

    const storedBill = await tableRepo.findById(tenantId, tBill.tableId);
    const openBill = await request(app)
      .post('/sessions/open')
      .send({ tenantId, tableId: tBill.tableId, qrKey: storedBill!.qrKey });
    await request(app)
      .post(`/sessions/${openBill.body.session.sessionId}/bill-request`)
      .set('x-tenant-id', tenantId)
      .set('x-session-id', openBill.body.session.sessionId);

    await request(app)
      .post('/reservations')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff')
      .send({
        tableId: tRes.tableId,
        customerName: 'Luis',
        phone: '3101234567',
        partySize: 2,
        reservedFor: new Date(Date.now() + 3 * 3600_000).toISOString(),
      });

    // Partial success batch
    const partialRes = await request(app)
      .post('/tables/batch/delete')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ tableIds: [tFree.tableId, tBill.tableId, tRes.tableId] });

    expect(partialRes.status).toBe(200);
    expect(partialRes.body).toEqual({
      deleted: [tFree.tableId],
      failed: [
        { tableId: tBill.tableId, code: 'TABLE_HAS_ACTIVE_SESSION' },
        { tableId: tRes.tableId, code: 'TABLE_HAS_ACTIVE_RESERVATION' },
      ],
    });

    // All fail -> 409 TABLES_NOT_DELETABLE
    const allFailRes = await request(app)
      .post('/tables/batch/delete')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ tableIds: [tBill.tableId, tRes.tableId] });

    expect(allFailRes.status).toBe(409);
    expect(allFailRes.body.error.code).toBe('TABLES_NOT_DELETABLE');
    expect(allFailRes.body.error.details.failed).toEqual([
      { tableId: tBill.tableId, code: 'TABLE_HAS_ACTIVE_SESSION' },
      { tableId: tRes.tableId, code: 'TABLE_HAS_ACTIVE_RESERVATION' },
    ]);
  });

  test('LUA_SOFT_DELETE_MANY handles billRequested sessions and tenant-filtered table:{id}:reservations', () => {
    expect(LUA_SOFT_DELETE_MANY).toContain('billRequested');
    expect(LUA_SOFT_DELETE_MANY).toContain(':reservations');
    expect(LUA_SOFT_DELETE_MANY).toContain('TABLE_HAS_ACTIVE_RESERVATION');
    expect(LUA_SOFT_DELETE_MANY).toContain('tenantId');
  });

  test('Roles matrix: GET /tables allows MONITOR with minimal projection; move denies CASHIER (403)', async () => {
    const { app, tableRepo } = createApp();

    const t1 = await request(app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: 'M1', zoneId: 'zone-1' });
    const t2 = await request(app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: 'M2', zoneId: 'zone-1' });

    const monitorGet = await request(app)
      .get('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR');
    expect(monitorGet.status).toBe(200);
    expect(monitorGet.body).toEqual([
      { tableId: t1.body.tableId, label: 'M1' },
      { tableId: t2.body.tableId, label: 'M2' },
    ]);

    const cashierGet = await request(app)
      .get('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'CASHIER');
    expect(cashierGet.status).toBe(200);

    const stored1 = await tableRepo.findById(tenantId, t1.body.tableId);
    const openRes = await request(app)
      .post('/sessions/open')
      .send({ tenantId, tableId: t1.body.tableId, qrKey: stored1!.qrKey });
    const sessionId = openRes.body.session.sessionId;

    const cashierMove1 = await request(app)
      .post(`/sessions/${sessionId}/move`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'CASHIER')
      .send({ targetTableId: t2.body.tableId });
    expect(cashierMove1.status).toBe(403);

    const cashierMove2 = await request(app)
      .post('/sessions/move')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'CASHIER')
      .send({ sessionId, targetTableId: t2.body.tableId });
    expect(cashierMove2.status).toBe(403);

    const waiterMove = await request(app)
      .post(`/sessions/${sessionId}/move`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'WAITER')
      .send({ targetTableId: t2.body.tableId });
    expect(waiterMove.status).toBe(200);
  });
});
