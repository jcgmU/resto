import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryReservationRepository,
} from '../../src/infrastructure/fakes/InMemorySessionAdapters';

describe('Test E: InMemoryTableRepository softDeleteMany with expired, recent, future & moved reservations', () => {
  const tenantId = 'tenant-unit-exp';

  function createRepos() {
    const sessionRepo = new InMemoryTableSessionRepository();
    const reservationRepo = new InMemoryReservationRepository();
    const tableRepo = new InMemoryTableRepository(sessionRepo, reservationRepo);
    tableRepo.tables = [];
    return { tableRepo, sessionRepo, reservationRepo };
  }

  test('E.1: active reservation from 3 hours ago allows deleting table and marks reservation cancelled', async () => {
    const { tableRepo, reservationRepo } = createRepos();

    await tableRepo.save(tenantId, {
      tableId: 'tb-exp-1',
      tenantId,
      label: 'Mesa Expirada',
      status: 'active',
      qrKey: 'qr-exp-1',
      createdAt: new Date().toISOString(),
    });

    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    await reservationRepo.save(tenantId, {
      id: 'res-exp-1',
      tenantId,
      tableId: 'tb-exp-1',
      customerName: 'Ana',
      phone: '3001112233',
      partySize: 2,
      reservedFor: threeHoursAgo,
      status: 'active',
      createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    });

    const nowIso = new Date().toISOString();
    const result = await tableRepo.softDeleteMany(tenantId, [
      { tableId: 'tb-exp-1', deletedAt: nowIso, newQrKey: 'qr-rot-1' },
    ]);

    expect(result).toEqual({ deleted: ['tb-exp-1'], failed: [] });
    expect((await tableRepo.findById(tenantId, 'tb-exp-1'))?.status).toBe('deleted');

    const resAfter = await reservationRepo.findById(tenantId, 'res-exp-1');
    expect(resAfter?.status).toBe('cancelled');
    expect((resAfter as any)?.updatedAt).toBeDefined();
  });

  test('E.2: future reservation and active reservation from 1 hour ago block deletion with TABLE_HAS_ACTIVE_RESERVATION and change nothing', async () => {
    const { tableRepo, reservationRepo } = createRepos();

    await tableRepo.save(tenantId, {
      tableId: 'tb-fut',
      tenantId,
      label: 'Mesa Futura',
      status: 'active',
      qrKey: 'qr-fut',
      createdAt: new Date().toISOString(),
    });
    await tableRepo.save(tenantId, {
      tableId: 'tb-1h',
      tenantId,
      label: 'Mesa 1h',
      status: 'active',
      qrKey: 'qr-1h',
      createdAt: new Date().toISOString(),
    });

    await reservationRepo.save(tenantId, {
      id: 'res-fut',
      tenantId,
      tableId: 'tb-fut',
      customerName: 'Pedro',
      phone: '3002223344',
      partySize: 4,
      reservedFor: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });
    await reservationRepo.save(tenantId, {
      id: 'res-1h',
      tenantId,
      tableId: 'tb-1h',
      customerName: 'Lucia',
      phone: '3003334455',
      partySize: 2,
      reservedFor: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });
    await reservationRepo.save(tenantId, {
      id: 'res-3h-same-table',
      tenantId,
      tableId: 'tb-1h',
      customerName: 'Carlos',
      phone: '3004445566',
      partySize: 2,
      reservedFor: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    const nowIso = new Date().toISOString();
    const resFut = await tableRepo.softDeleteMany(tenantId, [
      { tableId: 'tb-fut', deletedAt: nowIso, newQrKey: 'qr-rot-fut' },
    ]);
    expect(resFut).toEqual({
      deleted: [],
      failed: [{ tableId: 'tb-fut', code: 'TABLE_HAS_ACTIVE_RESERVATION' }],
    });
    expect((await tableRepo.findById(tenantId, 'tb-fut'))?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, 'res-fut'))?.status).toBe('active');

    const res1h = await tableRepo.softDeleteMany(tenantId, [
      { tableId: 'tb-1h', deletedAt: nowIso, newQrKey: 'qr-rot-1h' },
    ]);
    expect(res1h).toEqual({
      deleted: [],
      failed: [{ tableId: 'tb-1h', code: 'TABLE_HAS_ACTIVE_RESERVATION' }],
    });
    expect((await tableRepo.findById(tenantId, 'tb-1h'))?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, 'res-1h'))?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, 'res-3h-same-table'))?.status).toBe('active');
  });

  test('E.3: reservation moved to table B does not block deleting table A, blocks deleting table B, and malformed reservedFor blocks safely', async () => {
    const { tableRepo, reservationRepo } = createRepos();

    await tableRepo.save(tenantId, {
      tableId: 'tb-a',
      tenantId,
      label: 'Mesa A',
      status: 'active',
      qrKey: 'qr-a',
      createdAt: new Date().toISOString(),
    });
    await tableRepo.save(tenantId, {
      tableId: 'tb-b',
      tenantId,
      label: 'Mesa B',
      status: 'active',
      qrKey: 'qr-b',
      createdAt: new Date().toISOString(),
    });
    await tableRepo.save(tenantId, {
      tableId: 'tb-bad-date',
      tenantId,
      label: 'Mesa Fecha Invalida',
      status: 'active',
      qrKey: 'qr-bad',
      createdAt: new Date().toISOString(),
    });

    await reservationRepo.save(tenantId, {
      id: 'res-moved',
      tenantId,
      tableId: 'tb-b',
      customerName: 'Movida',
      phone: '3005556677',
      partySize: 3,
      reservedFor: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });
    await reservationRepo.save(tenantId, {
      id: 'res-bad-date',
      tenantId,
      tableId: 'tb-bad-date',
      customerName: 'Fecha Mala',
      phone: '3006667788',
      partySize: 2,
      reservedFor: '2020-01-01T00:00:00-05:00',
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    const originalListByTable = reservationRepo.listByTable.bind(reservationRepo);
    reservationRepo.listByTable = async (tId: string, tblId: string) => {
      const items = await originalListByTable(tId, tblId);
      if (tblId === 'tb-a') {
        const moved = await reservationRepo.findById(tId, 'res-moved');
        if (moved) return [...items, moved];
      }
      return items;
    };

    const nowIso = new Date().toISOString();
    const resDel = await tableRepo.softDeleteMany(tenantId, [
      { tableId: 'tb-a', deletedAt: nowIso, newQrKey: 'qr-rot-a' },
      { tableId: 'tb-b', deletedAt: nowIso, newQrKey: 'qr-rot-b' },
      { tableId: 'tb-bad-date', deletedAt: nowIso, newQrKey: 'qr-rot-bad' },
    ]);

    expect(resDel).toEqual({
      deleted: ['tb-a'],
      failed: [
        { tableId: 'tb-b', code: 'TABLE_HAS_ACTIVE_RESERVATION' },
        { tableId: 'tb-bad-date', code: 'TABLE_HAS_ACTIVE_RESERVATION' },
      ],
    });
    expect((await reservationRepo.findById(tenantId, 'res-moved'))?.status).toBe('active');
    expect((await reservationRepo.findById(tenantId, 'res-bad-date'))?.status).toBe('active');
  });
});
