import Redis from 'ioredis';
import request from 'supertest';
import { DomainError, ReservationDTO, ReservationRepository } from '@packages/shared-types';
import { createSessionApp } from '../src/app';
import {
  CancelReservationUseCaseImpl,
  CreateReservationUseCaseImpl,
} from '../src/application/ReservationUseCases';
import { RedisTableRepository } from '../src/infrastructure/redis/RedisTableRepository';
import { RedisTableSessionRepository } from '../src/infrastructure/redis/RedisTableSessionRepository';
import { RedisZoneRepository } from '../src/infrastructure/redis/RedisZoneRepository';
import { RedisReservationRepository } from '../src/infrastructure/redis/RedisReservationRepository';
import { RedisKeys } from '../src/infrastructure/redis/keys';

describe('Atomic Reservation Save vs Table Soft-Delete (Real Redis)', () => {
  let redis1: Redis;
  let redis2: Redis;
  let tableRepo1: RedisTableRepository;
  let tableRepo2: RedisTableRepository;
  let reservationRepo1: RedisReservationRepository;

  const createdTenants: string[] = [];
  const createdTableIds: string[] = [];
  const createdReservationIds: string[] = [];

  function createClient(): Redis {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      throw new Error('Missing required env REDIS_URL for test:real (refusing to fall back to dev Redis)');
    }
    return new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
  }

  function newTenant(label: string): string {
    const tenantId = `tenant-res-atomic-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    createdTenants.push(tenantId);
    return tenantId;
  }

  beforeAll(async () => {
    redis1 = createClient();
    redis2 = createClient();
    tableRepo1 = new RedisTableRepository(redis1);
    tableRepo2 = new RedisTableRepository(redis2);
    reservationRepo1 = new RedisReservationRepository(redis1);
  });

  afterAll(async () => {
    try {
      if (redis1) {
        for (const tenantId of createdTenants) {
          const keys = await redis1.keys(`*${tenantId}*`);
          if (keys.length > 0) {
            await redis1.del(...keys);
          }
        }
        if (createdReservationIds.length > 0) {
          await redis1.del(...createdReservationIds.map((id) => RedisKeys.reservation(id)));
        }
        if (createdTableIds.length > 0) {
          await redis1.del(...createdTableIds.map((id) => RedisKeys.tableReservations(id)));
        }
      }
    } finally {
      await Promise.all([
        redis1 ? redis1.quit().catch(() => {}) : Promise.resolve(),
        redis2 ? redis2.quit().catch(() => {}) : Promise.resolve(),
      ]);
    }
  });

  test('Test F: saving an active reservation on an already-deleted table rejects with TABLE_NOT_FOUND and writes nothing to Redis', async () => {
    const tenantId = newTenant('f');
    const tableId = `tb-f-${Date.now()}`;
    const resId = `res-f-${Date.now()}`;
    const lifecycleDeletedTableId = `tb-f-lc-${Date.now()}`;
    const lifecycleDeletedResId = `res-f-lc-${Date.now()}`;
    const missingTableId = `tb-f-missing-${Date.now()}`;
    const missingResId = `res-f-missing-${Date.now()}`;
    const otherTenantId = newTenant('f-other');
    const crossTenantResId = `res-f-cross-${Date.now()}`;

    createdTableIds.push(tableId, lifecycleDeletedTableId, missingTableId);
    createdReservationIds.push(resId, lifecycleDeletedResId, missingResId, crossTenantResId);

    // 1. Table soft-deleted via softDeleteMany (status === 'deleted')
    await tableRepo1.save(tenantId, {
      tableId,
      tenantId,
      label: 'Mesa F Eliminada',
      status: 'active',
      qrKey: 'qr-f-1',
      createdAt: new Date().toISOString(),
    });
    const delResult = await tableRepo1.softDeleteMany(tenantId, [
      { tableId, deletedAt: new Date().toISOString(), newQrKey: 'qr-f-1-rot' },
    ]);
    expect(delResult.deleted).toEqual([tableId]);

    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    let softDeletedErr: unknown;
    try {
      await reservationRepo1.save(tenantId, {
        id: resId,
        tenantId,
        tableId,
        customerName: 'Cliente F',
        phone: '3001112233',
        partySize: 2,
        reservedFor: futureIso,
        status: 'active',
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      softDeletedErr = err;
    }

    expect(softDeletedErr).toBeInstanceOf(DomainError);
    expect((softDeletedErr as DomainError).code).toBe('TABLE_NOT_FOUND');

    expect(await redis1.exists(RedisKeys.reservation(resId))).toBe(0);
    expect(await redis1.sismember(RedisKeys.tenantReservations(tenantId), resId)).toBe(0);
    expect(await redis1.sismember(RedisKeys.tableReservations(tableId), resId)).toBe(0);

    // 2. Table with lifecycle === 'deleted' in Redis JSON
    await redis1.set(
      RedisKeys.table(tenantId, lifecycleDeletedTableId),
      JSON.stringify({
        tableId: lifecycleDeletedTableId,
        tenantId,
        label: 'Mesa F Lifecycle Deleted',
        status: 'active',
        lifecycle: 'deleted',
        qrKey: 'qr-f-lc',
        createdAt: new Date().toISOString(),
      })
    );

    let lifecycleErr: unknown;
    try {
      await reservationRepo1.save(tenantId, {
        id: lifecycleDeletedResId,
        tenantId,
        tableId: lifecycleDeletedTableId,
        customerName: 'Cliente F Lifecycle',
        phone: '3001112233',
        partySize: 2,
        reservedFor: futureIso,
        status: 'active',
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      lifecycleErr = err;
    }

    expect(lifecycleErr).toBeInstanceOf(DomainError);
    expect((lifecycleErr as DomainError).code).toBe('TABLE_NOT_FOUND');
    expect(await redis1.exists(RedisKeys.reservation(lifecycleDeletedResId))).toBe(0);
    expect(await redis1.sismember(RedisKeys.tenantReservations(tenantId), lifecycleDeletedResId)).toBe(0);
    expect(await redis1.sismember(RedisKeys.tableReservations(lifecycleDeletedTableId), lifecycleDeletedResId)).toBe(0);

    // 3. Non-existent table key
    let missingErr: unknown;
    try {
      await reservationRepo1.save(tenantId, {
        id: missingResId,
        tenantId,
        tableId: missingTableId,
        customerName: 'Cliente F Missing',
        phone: '3001112233',
        partySize: 2,
        reservedFor: futureIso,
        status: 'active',
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      missingErr = err;
    }

    expect(missingErr).toBeInstanceOf(DomainError);
    expect((missingErr as DomainError).code).toBe('TABLE_NOT_FOUND');
    expect(await redis1.exists(RedisKeys.reservation(missingResId))).toBe(0);
    expect(await redis1.sismember(RedisKeys.tenantReservations(tenantId), missingResId)).toBe(0);
    expect(await redis1.sismember(RedisKeys.tableReservations(missingTableId), missingResId)).toBe(0);

    // 4. Table record owned by another tenant stored under key
    await redis1.set(
      RedisKeys.table(tenantId, 'tb-f-cross'),
      JSON.stringify({
        tableId: 'tb-f-cross',
        tenantId: otherTenantId,
        label: 'Mesa Otro Tenant',
        status: 'active',
        qrKey: 'qr-cross',
        createdAt: new Date().toISOString(),
      })
    );
    createdTableIds.push('tb-f-cross');

    let crossErr: unknown;
    try {
      await reservationRepo1.save(tenantId, {
        id: crossTenantResId,
        tenantId,
        tableId: 'tb-f-cross',
        customerName: 'Cliente Cross',
        phone: '3001112233',
        partySize: 2,
        reservedFor: futureIso,
        status: 'active',
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      crossErr = err;
    }

    expect(crossErr).toBeInstanceOf(DomainError);
    expect((crossErr as DomainError).code).toBe('TABLE_NOT_FOUND');
    expect(await redis1.exists(RedisKeys.reservation(crossTenantResId))).toBe(0);
    expect(await redis1.scard(RedisKeys.tenantReservations(tenantId))).toBe(0);
    expect(await redis1.scard(RedisKeys.tableReservations('tb-f-cross'))).toBe(0);
  });

  test('Test G: cancelling a reservation (status: cancelled) succeeds even if the table no longer exists or is deleted', async () => {
    const tenantId = newTenant('g');
    const tableId = `tb-g-${Date.now()}`;
    const resId1 = `res-g-1-${Date.now()}`;
    const resId2 = `res-g-2-${Date.now()}`;
    const missingTableId = `tb-g-missing-${Date.now()}`;
    createdTableIds.push(tableId, missingTableId);
    createdReservationIds.push(resId1, resId2);

    await tableRepo1.save(tenantId, {
      tableId,
      tenantId,
      label: 'Mesa G',
      status: 'active',
      qrKey: 'qr-g-1',
      createdAt: new Date().toISOString(),
    });

    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    await reservationRepo1.save(tenantId, {
      id: resId1,
      tenantId,
      tableId,
      customerName: 'Cliente G1',
      phone: '3001112233',
      partySize: 2,
      reservedFor: futureIso,
      status: 'active',
      notes: 'Ventana',
      createdAt: new Date().toISOString(),
    });

    // Remove the table key completely from Redis, then cancel via use case
    await redis1.del(RedisKeys.table(tenantId, tableId));

    const cancelUseCase = new CancelReservationUseCaseImpl(reservationRepo1);
    const cancelled = await cancelUseCase.execute({ tenantId, reservationId: resId1 });
    expect(cancelled.status).toBe('cancelled');

    const storedAfterCancel = await reservationRepo1.findById(tenantId, resId1);
    expect(storedAfterCancel?.status).toBe('cancelled');
    expect(storedAfterCancel?.notes).toBe('Ventana');

    // Direct save with status: 'cancelled' on a missing table also succeeds
    const directCancelled = await reservationRepo1.save(tenantId, {
      id: resId2,
      tenantId,
      tableId: missingTableId,
      customerName: 'Cliente G2',
      phone: '3004445566',
      partySize: 4,
      reservedFor: futureIso,
      status: 'cancelled',
      createdAt: new Date().toISOString(),
    });
    expect(directCancelled.status).toBe('cancelled');
    const stored2 = await reservationRepo1.findById(tenantId, resId2);
    expect(stored2?.status).toBe('cancelled');
  });

  test('Test H.1 (forced deterministic race): deleting table between findById and save fails with TABLE_NOT_FOUND and leaves zero active reservations', async () => {
    const tenantId = newTenant('h1');
    const tableId = `tb-h1-${Date.now()}`;
    const resId = `res-h1-${Date.now()}`;
    createdTableIds.push(tableId);
    createdReservationIds.push(resId);

    await tableRepo1.save(tenantId, {
      tableId,
      tenantId,
      label: 'Mesa H1 Race',
      status: 'active',
      qrKey: 'qr-h1',
      createdAt: new Date().toISOString(),
    });

    let hookExecuted = false;
    const hookedReservationRepo: ReservationRepository = {
      save: async (tId, reservation) => {
        hookExecuted = true;
        const delRes = await tableRepo2.softDeleteMany(tId, [
          {
            tableId: reservation.tableId,
            deletedAt: new Date().toISOString(),
            newQrKey: 'qr-h1-deleted',
          },
        ]);
        expect(delRes.deleted).toEqual([reservation.tableId]);
        return reservationRepo1.save(tId, reservation);
      },
      findById: (tId, id) => reservationRepo1.findById(tId, id),
      listByTenant: (tId, filter) => reservationRepo1.listByTenant(tId, filter),
      listByTable: (tId, tbId) => reservationRepo1.listByTable(tId, tbId),
      delete: (tId, id) => reservationRepo1.delete(tId, id),
    };

    const createReservationUseCase = new CreateReservationUseCaseImpl(
      hookedReservationRepo,
      tableRepo1
    );

    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    let raceErr: unknown;
    try {
      await createReservationUseCase.execute({
        tenantId,
        tableId,
        customerName: 'Cliente Race H1',
        phone: '3009998877',
        partySize: 2,
        reservedFor: futureIso,
        id: resId,
      });
    } catch (err) {
      raceErr = err;
    }

    expect(hookExecuted).toBe(true);
    expect(raceErr).toBeInstanceOf(DomainError);
    expect((raceErr as DomainError).code).toBe('TABLE_NOT_FOUND');

    const tableAfter = await tableRepo1.findById(tenantId, tableId);
    expect(tableAfter?.status).toBe('deleted');

    const activeOnTable = (await reservationRepo1.listByTable(tenantId, tableId)).filter(
      (r) => r.status === 'active'
    );
    expect(activeOnTable).toHaveLength(0);
    expect(await redis1.exists(RedisKeys.reservation(resId))).toBe(0);
    expect(await redis1.sismember(RedisKeys.tenantReservations(tenantId), resId)).toBe(0);
    expect(await redis1.sismember(RedisKeys.tableReservations(tableId), resId)).toBe(0);

    // Also verify HTTP route POST /reservations maps the forced-race TABLE_NOT_FOUND to 404
    const httpTableId = `tb-h1-http-${Date.now()}`;
    const httpResId = `res-h1-http-${Date.now()}`;
    createdTableIds.push(httpTableId);
    createdReservationIds.push(httpResId);

    await tableRepo1.save(tenantId, {
      tableId: httpTableId,
      tenantId,
      label: 'Mesa H1 HTTP Race',
      status: 'active',
      qrKey: 'qr-h1-http',
      createdAt: new Date().toISOString(),
    });

    const app = createSessionApp({
      redis: redis1,
      tableRepo: tableRepo1,
      sessionRepo: new RedisTableSessionRepository(redis1),
      zoneRepo: new RedisZoneRepository(redis1),
      reservationRepo: hookedReservationRepo,
    });

    const httpReq = request(app)
      .post('/reservations')
      .set('x-tenant-id', tenantId)
      .set('x-user-role', 'staff');
    if (process.env.INTERNAL_SHARED_SECRET) {
      httpReq.set('x-internal-token', process.env.INTERNAL_SHARED_SECRET);
    }

    const httpRes = await httpReq.send({
      id: httpResId,
      tableId: httpTableId,
      customerName: 'Cliente HTTP Race',
      phone: '3008887766',
      partySize: 2,
      reservedFor: futureIso,
    });

    expect(httpRes.status).toBe(404);
    expect(httpRes.body.error?.code).toBe('TABLE_NOT_FOUND');
    expect((await tableRepo1.findById(tenantId, httpTableId))?.status).toBe('deleted');
    expect(await redis1.exists(RedisKeys.reservation(httpResId))).toBe(0);
    expect(await redis1.sismember(RedisKeys.tableReservations(httpTableId), httpResId)).toBe(0);
  });

  test('Test H.2 (200-iteration concurrency race): concurrent save vs softDeleteMany across two Redis connections never leaves an active reservation on a deleted table', async () => {
    const tenantId = newTenant('h2');
    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    let violations = 0;

    for (let i = 0; i < 200; i++) {
      const tableId = `tb-h2-${i}`;
      const resId = `res-h2-${i}`;
      createdTableIds.push(tableId);
      createdReservationIds.push(resId);

      await tableRepo1.save(tenantId, {
        tableId,
        tenantId,
        label: `Mesa Race ${i}`,
        status: 'active',
        qrKey: `qr-h2-${i}`,
        createdAt: new Date().toISOString(),
      });

      const reservation: ReservationDTO = {
        id: resId,
        tenantId,
        tableId,
        customerName: `Cliente Race ${i}`,
        phone: '3001112233',
        partySize: 2,
        reservedFor: futureIso,
        status: 'active',
        createdAt: new Date().toISOString(),
      };

      const startSave = () => reservationRepo1.save(tenantId, reservation);
      const startDelete = () =>
        tableRepo2.softDeleteMany(tenantId, [
          {
            tableId,
            deletedAt: new Date().toISOString(),
            newQrKey: `qr-h2-del-${i}`,
          },
        ]);

      let saveOutcome: PromiseSettledResult<ReservationDTO>;
      let deleteOutcome: PromiseSettledResult<{
        deleted: string[];
        failed: Array<{
          tableId: string;
          code: 'TABLE_HAS_ACTIVE_SESSION' | 'TABLE_HAS_ACTIVE_RESERVATION' | 'TABLE_NOT_FOUND';
        }>;
      }>;

      if (i % 2 === 0) {
        [saveOutcome, deleteOutcome] = await Promise.allSettled([startSave(), startDelete()]);
      } else {
        [deleteOutcome, saveOutcome] = await Promise.allSettled([startDelete(), startSave()]);
      }

      const tableAfter = await tableRepo1.findById(tenantId, tableId);
      const activeReservations = (await reservationRepo1.listByTable(tenantId, tableId)).filter(
        (r) => r.status === 'active'
      );

      if (tableAfter?.status === 'deleted' && activeReservations.length > 0) {
        violations++;
      }

      if (tableAfter?.status === 'deleted') {
        expect(activeReservations).toHaveLength(0);
        expect(saveOutcome.status).toBe('rejected');
        if (saveOutcome.status === 'rejected') {
          expect(saveOutcome.reason).toBeInstanceOf(DomainError);
          expect((saveOutcome.reason as DomainError).code).toBe('TABLE_NOT_FOUND');
        }
        expect(deleteOutcome.status).toBe('fulfilled');
        if (deleteOutcome.status === 'fulfilled') {
          expect(deleteOutcome.value.deleted).toEqual([tableId]);
        }
        expect(await redis1.exists(RedisKeys.reservation(resId))).toBe(0);
        expect(await redis1.sismember(RedisKeys.tableReservations(tableId), resId)).toBe(0);
        expect(await redis1.sismember(RedisKeys.tenantReservations(tenantId), resId)).toBe(0);
      } else {
        expect(tableAfter?.status).toBe('active');
        expect(saveOutcome.status).toBe('fulfilled');
        expect(activeReservations).toHaveLength(1);
        expect(deleteOutcome.status).toBe('fulfilled');
        if (deleteOutcome.status === 'fulfilled') {
          expect(deleteOutcome.value.failed).toEqual([
            { tableId, code: 'TABLE_HAS_ACTIVE_RESERVATION' },
          ]);
        }
      }
    }

    expect(violations).toBe(0);
  }, 60000);
});
