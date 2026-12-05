import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createSessionApp } from '../../src/app';
import { config } from '../../src/config';
import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryZoneRepository,
  InMemoryReservationRepository,
} from '../../src/infrastructure/fakes/InMemorySessionAdapters';

describe('GET /tables MONITOR minimal projection & role restrictions', () => {
  const tenantId = 'tenant-monitor-tables';

  function createApp() {
    const sessionRepo = new InMemoryTableSessionRepository();
    const zoneRepo = new InMemoryZoneRepository();
    const reservationRepo = new InMemoryReservationRepository();
    const tableRepo = new InMemoryTableRepository(sessionRepo);
    tableRepo.tables = [];

    zoneRepo.zones.push({
      id: 'zone-1',
      tenantId,
      name: 'Terraza',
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

  async function seedRichTable(ctx: ReturnType<typeof createApp>) {
    const { app, tableRepo, reservationRepo } = ctx;

    const createRes = await request(app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: 'Mesa Terraza 1', zoneId: 'zone-1', capacity: 6 });
    expect(createRes.status).toBe(201);
    const tableId = createRes.body.tableId as string;

    // Open an active session on this table
    const stored = await tableRepo.findById(tenantId, tableId);
    const openRes = await request(app)
      .post('/sessions/open')
      .send({ tenantId, tableId, qrKey: stored!.qrKey });
    expect(openRes.status).toBe(200);

    // Add an active reservation for today on this table
    await reservationRepo.save(tenantId, {
      id: 'res-today-1',
      tenantId,
      tableId,
      customerName: 'Cliente VIP',
      phone: '3001234567',
      partySize: 4,
      reservedFor: new Date().toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    // Add a deleted table to verify deleted tables are excluded
    const deletedRes = await request(app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin')
      .send({ label: 'Mesa Eliminada', zoneId: 'zone-1' });
    expect(deletedRes.status).toBe(201);
    const delRes = await request(app)
      .delete(`/tables/${deletedRes.body.tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'admin');
    expect(delRes.status).toBe(200);

    return { tableId, label: 'Mesa Terraza 1' };
  }

  test('Test A: MONITOR via x-user-role receives 200 with ONLY { tableId, label } and does not query sessions/reservations', async () => {
    const ctx = createApp();
    const { tableId, label } = await seedRichTable(ctx);

    const sessionSpy = jest.spyOn(ctx.sessionRepo, 'findActiveByTable');
    const reservationSpy = jest.spyOn(ctx.reservationRepo, 'listByTenant');

    const res = await request(ctx.app)
      .get('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ tableId, label }]);
    expect(Object.keys(res.body[0]).sort()).toEqual(['label', 'tableId']);
    expect(sessionSpy).not.toHaveBeenCalled();
    expect(reservationSpy).not.toHaveBeenCalled();
  });

  test('Test B: MONITOR via JWT only (no x-user-role header) receives 200 with ONLY { tableId, label } and does not query sessions/reservations', async () => {
    const ctx = createApp();
    const { tableId, label } = await seedRichTable(ctx);

    const sessionSpy = jest.spyOn(ctx.sessionRepo, 'findActiveByTable');
    const reservationSpy = jest.spyOn(ctx.reservationRepo, 'listByTenant');

    const monitorToken = jwt.sign(
      { sub: 'monitor-user-1', role: 'MONITOR', tenantId },
      config.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const res = await request(ctx.app)
      .get('/tables')
      .set('x-tenant-id', tenantId)
      .set('Authorization', `Bearer ${monitorToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ tableId, label }]);
    expect(Object.keys(res.body[0]).sort()).toEqual(['label', 'tableId']);
    expect(sessionSpy).not.toHaveBeenCalled();
    expect(reservationSpy).not.toHaveBeenCalled();
  });

  test('Test C: MONITOR gets 403 on all other table/QR routes; CASHIER still gets full response on GET /tables', async () => {
    const ctx = createApp();
    const { tableId } = await seedRichTable(ctx);

    // Create single
    const createSingle = await request(ctx.app)
      .post('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR')
      .send({ label: 'No Permitida', zoneId: 'zone-1' });
    expect(createSingle.status).toBe(403);

    // Create batch
    const createBatch = await request(ctx.app)
      .post('/tables/batch')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR')
      .send({ labels: ['B1', 'B2'], zoneId: 'zone-1' });
    expect(createBatch.status).toBe(403);

    // Edit single
    const editSingle = await request(ctx.app)
      .patch(`/tables/${tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR')
      .send({ label: 'Hackeada' });
    expect(editSingle.status).toBe(403);

    // Edit batch
    const editBatch = await request(ctx.app)
      .patch('/tables/batch')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR')
      .send({ tableIds: [tableId], capacity: 2 });
    expect(editBatch.status).toBe(403);

    // Delete single
    const deleteSingle = await request(ctx.app)
      .delete(`/tables/${tableId}`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR');
    expect(deleteSingle.status).toBe(403);

    // Delete batch
    const deleteBatch = await request(ctx.app)
      .post('/tables/batch/delete')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR')
      .send({ tableIds: [tableId] });
    expect(deleteBatch.status).toBe(403);

    // View QR
    const getQr = await request(ctx.app)
      .get(`/tables/${tableId}/qr`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR');
    expect(getQr.status).toBe(403);

    // Rotate QR
    const rotateQr = await request(ctx.app)
      .post(`/tables/${tableId}/qr/rotate`)
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'MONITOR');
    expect(rotateQr.status).toBe(403);

    // CASHIER still receives full enriched response
    const cashierGet = await request(ctx.app)
      .get('/tables')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'CASHIER');
    expect(cashierGet.status).toBe(200);
    expect(cashierGet.body).toHaveLength(1);
    expect(cashierGet.body[0]).toMatchObject({
      tableId,
      label: 'Mesa Terraza 1',
      zoneId: 'zone-1',
      capacity: 6,
      status: 'OCCUPIED',
      lifecycle: 'active',
    });
    expect(Object.keys(cashierGet.body[0]).length).toBeGreaterThan(2);
  });
});
