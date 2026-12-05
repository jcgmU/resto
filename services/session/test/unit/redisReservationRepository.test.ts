import type Redis from 'ioredis';
import { DomainError, ReservationDTO } from '@packages/shared-types';
import {
  LUA_SAVE_RESERVATION,
  RedisReservationRepository,
} from '../../src/infrastructure/redis/RedisReservationRepository';
import { RedisKeys } from '../../src/infrastructure/redis/keys';

describe('RedisReservationRepository.save atomic Lua script (unit)', () => {
  const tenantId = 'tenant-unit-1';
  const baseReservation: ReservationDTO = {
    id: 'res-unit-1',
    tenantId,
    tableId: 'tb-unit-1',
    customerName: 'Ana Lopez',
    phone: '3001234567',
    partySize: 4,
    reservedFor: '2026-07-01T20:00:00.000Z',
    status: 'active',
    notes: 'Mesa tranquila',
    createdAt: '2026-07-01T10:00:00.000Z',
  };

  test('LUA_SAVE_RESERVATION guards active saves on table existence, tenantId, lifecycle, and status', () => {
    expect(LUA_SAVE_RESERVATION).toContain("if status == 'active' then");
    expect(LUA_SAVE_RESERVATION).toContain('tableObj.tenantId ~= reservationTenantId');
    expect(LUA_SAVE_RESERVATION).toContain("tableObj.lifecycle == 'deleted'");
    expect(LUA_SAVE_RESERVATION).toContain("tableObj.status == 'deleted'");
    expect(LUA_SAVE_RESERVATION).toContain("return 'ERR_TABLE_NOT_FOUND'");
    expect(LUA_SAVE_RESERVATION).toContain("redis.call('HSET', resKey");
    expect(LUA_SAVE_RESERVATION).toContain("redis.call('SADD', tenantSet, id)");
    expect(LUA_SAVE_RESERVATION).toContain("redis.call('SADD', tableSet, id)");
  });

  test('calls redis.eval with expected keys and arguments and returns reservation on OK', async () => {
    const evalMock = jest.fn().mockResolvedValue('OK');
    const repo = new RedisReservationRepository({ eval: evalMock } as unknown as Redis);

    const saved = await repo.save(tenantId, baseReservation);

    expect(saved).toEqual(baseReservation);
    expect(evalMock).toHaveBeenCalledTimes(1);
    expect(evalMock).toHaveBeenCalledWith(
      LUA_SAVE_RESERVATION,
      4,
      RedisKeys.reservation(baseReservation.id),
      RedisKeys.tenantReservations(tenantId),
      RedisKeys.tableReservations(baseReservation.tableId),
      RedisKeys.table(tenantId, baseReservation.tableId),
      tenantId,
      baseReservation.tenantId,
      baseReservation.id,
      baseReservation.tableId,
      baseReservation.customerName,
      baseReservation.phone,
      '4',
      baseReservation.reservedFor,
      'active',
      baseReservation.createdAt,
      '1',
      'Mesa tranquila'
    );
  });

  test('throws DomainError TABLE_NOT_FOUND when Lua returns ERR_TABLE_NOT_FOUND', async () => {
    const evalMock = jest.fn().mockResolvedValue('ERR_TABLE_NOT_FOUND');
    const repo = new RedisReservationRepository({ eval: evalMock } as unknown as Redis);

    let caught: unknown;
    try {
      await repo.save(tenantId, baseReservation);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DomainError);
    expect((caught as DomainError).code).toBe('TABLE_NOT_FOUND');
  });

  test('passes status=cancelled and hasNotes=0 when notes are omitted', async () => {
    const evalMock = jest.fn().mockResolvedValue('OK');
    const repo = new RedisReservationRepository({ eval: evalMock } as unknown as Redis);
    const cancelled: ReservationDTO = {
      id: baseReservation.id,
      tenantId: baseReservation.tenantId,
      tableId: baseReservation.tableId,
      customerName: baseReservation.customerName,
      phone: baseReservation.phone,
      partySize: baseReservation.partySize,
      reservedFor: baseReservation.reservedFor,
      status: 'cancelled',
      createdAt: baseReservation.createdAt,
    };

    const saved = await repo.save(tenantId, cancelled);

    expect(saved).toEqual(cancelled);
    expect(evalMock).toHaveBeenCalledWith(
      LUA_SAVE_RESERVATION,
      4,
      RedisKeys.reservation(cancelled.id),
      RedisKeys.tenantReservations(tenantId),
      RedisKeys.tableReservations(cancelled.tableId),
      RedisKeys.table(tenantId, cancelled.tableId),
      tenantId,
      cancelled.tenantId,
      cancelled.id,
      cancelled.tableId,
      cancelled.customerName,
      cancelled.phone,
      '4',
      cancelled.reservedFor,
      'cancelled',
      cancelled.createdAt,
      '0',
      ''
    );
  });
});
