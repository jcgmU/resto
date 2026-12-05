import Redis from 'ioredis';
import {
  ReservationRepository,
  ReservationDTO,
  ReservationStatus,
  DomainError,
} from '@packages/shared-types';
import { RedisKeys } from './keys';
import { config } from '../../config';
import { toRestaurantDateKey } from '../../domain/restaurantTime';

export const LUA_SAVE_RESERVATION = `
local resKey = KEYS[1]
local tenantSet = KEYS[2]
local tableSet = KEYS[3]
local tableKey = KEYS[4]

local tenantId = ARGV[1]
local reservationTenantId = ARGV[2]
local id = ARGV[3]
local tableId = ARGV[4]
local customerName = ARGV[5]
local phone = ARGV[6]
local partySize = ARGV[7]
local reservedFor = ARGV[8]
local status = ARGV[9]
local createdAt = ARGV[10]
local hasNotes = ARGV[11]
local notes = ARGV[12]

if status == 'active' then
  local tableRaw = redis.call('GET', tableKey)
  if not tableRaw then
    return 'ERR_TABLE_NOT_FOUND'
  end

  local ok, tableObj = pcall(cjson.decode, tableRaw)
  if not ok or type(tableObj) ~= 'table' then
    return 'ERR_TABLE_NOT_FOUND'
  end

  if tableObj.tenantId ~= reservationTenantId or tableObj.tenantId ~= tenantId then
    return 'ERR_TABLE_NOT_FOUND'
  end

  if tableObj.lifecycle == 'deleted' or tableObj.status == 'deleted' then
    return 'ERR_TABLE_NOT_FOUND'
  end
end

if hasNotes == '1' then
  redis.call('HSET', resKey,
    'id', id,
    'tenantId', tenantId,
    'tableId', tableId,
    'customerName', customerName,
    'phone', phone,
    'partySize', partySize,
    'reservedFor', reservedFor,
    'status', status,
    'createdAt', createdAt,
    'notes', notes
  )
else
  redis.call('HSET', resKey,
    'id', id,
    'tenantId', tenantId,
    'tableId', tableId,
    'customerName', customerName,
    'phone', phone,
    'partySize', partySize,
    'reservedFor', reservedFor,
    'status', status,
    'createdAt', createdAt
  )
end

redis.call('SADD', tenantSet, id)
redis.call('SADD', tableSet, id)

return 'OK'
`;

export class RedisReservationRepository implements ReservationRepository {
  constructor(
    private readonly redis: Redis,
    private readonly timeZone: string = config.RESTAURANT_TIMEZONE
  ) {}

  async save(tenantId: string, reservation: ReservationDTO): Promise<ReservationDTO> {
    const key = RedisKeys.reservation(reservation.id);
    const tenantSet = RedisKeys.tenantReservations(tenantId);
    const tableSet = RedisKeys.tableReservations(reservation.tableId);
    const tableKey = RedisKeys.table(tenantId, reservation.tableId);
    const reservationTenantId = reservation.tenantId || tenantId;
    const hasNotes = reservation.notes ? '1' : '0';
    const notes = reservation.notes ?? '';

    const result = await this.redis.eval(
      LUA_SAVE_RESERVATION,
      4,
      key,
      tenantSet,
      tableSet,
      tableKey,
      tenantId,
      reservationTenantId,
      reservation.id,
      reservation.tableId,
      reservation.customerName,
      reservation.phone,
      String(reservation.partySize),
      reservation.reservedFor,
      reservation.status,
      reservation.createdAt,
      hasNotes,
      notes
    );

    if (result === 'ERR_TABLE_NOT_FOUND') {
      throw new DomainError('TABLE_NOT_FOUND', `Mesa ${reservation.tableId} no encontrada`);
    }

    return reservation;
  }

  async findById(tenantId: string, reservationId: string): Promise<ReservationDTO | null> {
    const key = RedisKeys.reservation(reservationId);
    const raw = await this.redis.hgetall(key);
    if (!raw || !raw.id || raw.tenantId !== tenantId) {
      return null;
    }

    return {
      id: raw.id,
      tenantId: raw.tenantId,
      tableId: raw.tableId,
      customerName: raw.customerName,
      phone: raw.phone,
      partySize: Number(raw.partySize),
      reservedFor: raw.reservedFor,
      status: raw.status as ReservationStatus,
      notes: raw.notes || undefined,
      createdAt: raw.createdAt,
    };
  }

  async listByTenant(
    tenantId: string,
    filter?: { tableId?: string; date?: string; status?: ReservationStatus }
  ): Promise<ReservationDTO[]> {
    let ids: string[];
    if (filter?.tableId) {
      ids = await this.redis.smembers(RedisKeys.tableReservations(filter.tableId));
    } else {
      ids = await this.redis.smembers(RedisKeys.tenantReservations(tenantId));
    }
    if (!ids.length) return [];

    const pipeline = this.redis.pipeline();
    ids.forEach((id) => pipeline.hgetall(RedisKeys.reservation(id)));
    const results = await pipeline.exec();

    const reservations: ReservationDTO[] = [];
    for (const [err, raw] of results || []) {
      if (!err && raw && (raw as Record<string, string>).id && (raw as Record<string, string>).tenantId === tenantId) {
        const item = raw as Record<string, string>;
        if (filter?.status && item.status !== filter.status) continue;
        if (filter?.date && toRestaurantDateKey(item.reservedFor, this.timeZone) !== filter.date) continue;
        if (filter?.tableId && item.tableId !== filter.tableId) continue;

        reservations.push({
          id: item.id,
          tenantId: item.tenantId,
          tableId: item.tableId,
          customerName: item.customerName,
          phone: item.phone,
          partySize: Number(item.partySize),
          reservedFor: item.reservedFor,
          status: item.status as ReservationStatus,
          notes: item.notes || undefined,
          createdAt: item.createdAt,
        });
      }
    }

    reservations.sort((a, b) => new Date(a.reservedFor).getTime() - new Date(b.reservedFor).getTime());
    return reservations;
  }

  async listByTable(tenantId: string, tableId: string): Promise<ReservationDTO[]> {
    return this.listByTenant(tenantId, { tableId });
  }

  async delete(tenantId: string, reservationId: string): Promise<void> {
    const raw = await this.redis.hgetall(RedisKeys.reservation(reservationId));
    if (!raw || !raw.id) return;

    await this.redis
      .multi()
      .del(RedisKeys.reservation(reservationId))
      .srem(RedisKeys.tenantReservations(tenantId), reservationId)
      .srem(RedisKeys.tableReservations(raw.tableId), reservationId)
      .exec();
  }
}
