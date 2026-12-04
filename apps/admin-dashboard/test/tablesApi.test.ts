import { renderHook, act, waitFor } from '@testing-library/react';
import { ApiClient } from '../src/lib/api';
import {
  createTablesBatch,
  updateTablesBatch,
  updateTable,
  deleteTablesBatch,
  isMutationAllowed,
  canMutateTables,
  isTableDisabled,
} from '../src/lib/tablesApi';
import { useTablesData, getTableStatusInfo } from '../src/components/mesas/useTablesData';

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('tablesApi & useTablesData (U5 + Q4)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    ApiClient.token = 'mock-admin-token';
    jest.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });

  describe('ApiClient.request soporta formato de error anidado { error: { code, message, details } }', () => {
    test('preserva code, message, status y details cuando session responde error anidado', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 409,
        headers: { get: () => 'application/json' },
        json: async () => ({
          error: {
            code: 'TABLE_LABEL_TAKEN',
            message: 'Nombre de mesa duplicado',
            details: { conflicts: ['Mesa 1'] },
          },
        }),
      })) as any;

      await expect(ApiClient.request('/v1/tables/batch', { method: 'POST' })).rejects.toMatchObject({
        status: 409,
        code: 'TABLE_LABEL_TAKEN',
        message: 'Nombre de mesa duplicado',
        details: { conflicts: ['Mesa 1'] },
      });
    });

    test('preserva compatibilidad con error plano { code, message, details }', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 400,
        headers: { get: () => 'application/json' },
        json: async () => ({
          code: 'VALIDATION_ERROR',
          message: 'Datos inválidos',
          details: { field: 'count' },
        }),
      })) as any;

      await expect(ApiClient.request('/v1/tables/batch', { method: 'POST' })).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Datos inválidos',
        details: { field: 'count' },
      });
    });
  });

  describe('createTablesBatch (Q4 con zoneId y capacity)', () => {
    test('envía POST /v1/tables/batch con { prefix, count, start, zoneId, capacity } y normaliza tables Q4', async () => {
      const spy = jest.spyOn(ApiClient, 'request').mockResolvedValueOnce({
        status: 201,
        data: {
          tables: [
            {
              tableId: 'table-1',
              label: 'Mesa 1',
              status: 'AVAILABLE',
              lifecycle: 'active',
              zoneId: 'zone-1',
              capacity: 4,
              createdAt: '2026-10-27T10:00:00Z',
            },
            {
              tableId: 'table-2',
              label: 'Mesa 2',
              status: 'AVAILABLE',
              lifecycle: 'active',
              zoneId: 'zone-1',
              capacity: 4,
              createdAt: '2026-10-27T10:00:00Z',
            },
          ],
        },
      });

      const res = await createTablesBatch({
        prefix: 'Mesa',
        count: 2,
        start: 1,
        zoneId: 'zone-1',
        capacity: 4,
      });

      expect(spy).toHaveBeenCalledWith('/v1/tables/batch', {
        method: 'POST',
        body: JSON.stringify({
          prefix: 'Mesa',
          count: 2,
          start: 1,
          zoneId: 'zone-1',
          capacity: 4,
        }),
      });
      expect(res.tables).toHaveLength(2);
      expect(res.tables[0].tableId).toBe('table-1');
      expect(res.tables[0].status).toBe('AVAILABLE');
      expect(res.tables[0].lifecycle).toBe('active');
      expect(res.tables[0].zoneId).toBe('zone-1');
      expect(res.tables[0].capacity).toBe(4);
    });

    test('envía POST /v1/tables/batch con { labels, zoneId, capacity } y propaga error 409 con code y details', async () => {
      const apiErr: any = new Error('Etiqueta ocupada');
      apiErr.status = 409;
      apiErr.code = 'TABLE_LABEL_TAKEN';
      apiErr.details = { conflicts: ['Terraza 1'] };
      jest.spyOn(ApiClient, 'request').mockRejectedValueOnce(apiErr);

      await expect(
        createTablesBatch({ labels: ['Terraza 1'], zoneId: 'zone-terraza', capacity: 6 })
      ).rejects.toMatchObject({
        status: 409,
        code: 'TABLE_LABEL_TAKEN',
        message: 'Etiqueta ocupada',
        details: { conflicts: ['Terraza 1'] },
      });
    });
  });

  describe('updateTablesBatch y updateTable (Q4)', () => {
    test('updateTablesBatch envía PATCH /v1/tables/batch con { updates } usando vocabulario Q4', async () => {
      const spy = jest.spyOn(ApiClient, 'request').mockResolvedValueOnce({
        status: 200,
        data: {
          tables: [
            {
              tableId: 'table-1',
              label: 'VIP 1',
              status: 'DISABLED',
              lifecycle: 'inactive',
              zoneId: 'zone-vip',
              capacity: 6,
              createdAt: '2026-10-27T10:00:00Z',
            },
          ],
        },
      });

      const updates = [
        {
          tableId: 'table-1',
          label: 'VIP 1',
          status: 'DISABLED' as const,
          zoneId: 'zone-vip',
          capacity: 6,
        },
      ];
      const res = await updateTablesBatch(updates);

      expect(spy).toHaveBeenCalledWith('/v1/tables/batch', {
        method: 'PATCH',
        body: JSON.stringify({ updates }),
      });
      expect(res.tables).toEqual([
        {
          tableId: 'table-1',
          label: 'VIP 1',
          status: 'DISABLED',
          lifecycle: 'inactive',
          zoneId: 'zone-vip',
          capacity: 6,
          createdAt: '2026-10-27T10:00:00Z',
        },
      ]);
      expect(isTableDisabled(res.tables[0])).toBe(true);
    });

    test('updateTable envía PATCH /v1/tables/:tableId con patch y devuelve TableItem normalizado', async () => {
      const spy = jest.spyOn(ApiClient, 'request').mockResolvedValueOnce({
        status: 200,
        data: {
          tableId: 'table-1',
          label: 'Barra 1',
          status: 'AVAILABLE',
          lifecycle: 'active',
          capacity: 2,
          createdAt: '2026-10-27T10:00:00Z',
        },
      });

      const updated = await updateTable('table-1', { label: 'Barra 1', capacity: 2 });

      expect(spy).toHaveBeenCalledWith('/v1/tables/table-1', {
        method: 'PATCH',
        body: JSON.stringify({ label: 'Barra 1', capacity: 2 }),
      });
      expect(updated.label).toBe('Barra 1');
      expect(updated.lifecycle).toBe('active');
      expect(isTableDisabled(updated)).toBe(false);
    });
  });

  describe('deleteTablesBatch', () => {
    test('envía POST /v1/tables/batch/delete con { tableIds } y devuelve { deleted, failed } incluyendo TABLE_HAS_ACTIVE_RESERVATION', async () => {
      const spy = jest.spyOn(ApiClient, 'request').mockResolvedValueOnce({
        status: 200,
        data: {
          deleted: ['table-1'],
          failed: [
            { tableId: 'table-2', code: 'TABLE_HAS_ACTIVE_SESSION' },
            { tableId: 'table-3', code: 'TABLE_HAS_ACTIVE_RESERVATION' },
          ],
        },
      });

      const res = await deleteTablesBatch(['table-1', 'table-2', 'table-3']);

      expect(spy).toHaveBeenCalledWith('/v1/tables/batch/delete', {
        method: 'POST',
        body: JSON.stringify({ tableIds: ['table-1', 'table-2', 'table-3'] }),
      });
      expect(res).toEqual({
        deleted: ['table-1'],
        failed: [
          { tableId: 'table-2', code: 'TABLE_HAS_ACTIVE_SESSION' },
          { tableId: 'table-3', code: 'TABLE_HAS_ACTIVE_RESERVATION' },
        ],
      });
    });

    test('propaga 409 TABLES_NOT_DELETABLE preservando details.failed', async () => {
      const err: any = new Error('Ninguna mesa pudo eliminarse');
      err.status = 409;
      err.code = 'TABLES_NOT_DELETABLE';
      err.details = {
        deleted: [],
        failed: [{ tableId: 'table-2', code: 'TABLE_HAS_ACTIVE_SESSION' }],
      };
      jest.spyOn(ApiClient, 'request').mockRejectedValueOnce(err);

      await expect(deleteTablesBatch(['table-2'])).rejects.toMatchObject({
        status: 409,
        code: 'TABLES_NOT_DELETABLE',
        details: {
          deleted: [],
          failed: [{ tableId: 'table-2', code: 'TABLE_HAS_ACTIVE_SESSION' }],
        },
      });
    });
  });

  describe('isMutationAllowed y canMutateTables', () => {
    test('permite ADMIN y MANAGER (case-insensitive) y bloquea STAFF, WAITER, CASHIER, MONITOR y CUSTOMER', () => {
      expect(isMutationAllowed('ADMIN')).toBe(true);
      expect(isMutationAllowed('admin')).toBe(true);
      expect(isMutationAllowed('MANAGER')).toBe(true);
      expect(isMutationAllowed('manager')).toBe(true);
      expect(isMutationAllowed('STAFF')).toBe(false);
      expect(isMutationAllowed('staff')).toBe(false);
      expect(isMutationAllowed('WAITER')).toBe(false);
      expect(isMutationAllowed('CASHIER')).toBe(false);
      expect(isMutationAllowed('MONITOR')).toBe(false);
      expect(isMutationAllowed('CUSTOMER')).toBe(false);
    });

    test('cuando role es null/undefined, solo permite tokens mock de test admin/manager y deniega el resto', () => {
      expect(isMutationAllowed(null)).toBe(false);
      expect(isMutationAllowed(undefined, null)).toBe(false);
      expect(isMutationAllowed(null, 'some-random-opaque-token')).toBe(false);
      expect(isMutationAllowed(null, 'mock-staff-token')).toBe(false);
      expect(isMutationAllowed(null, 'mock-admin-token')).toBe(true);
      expect(isMutationAllowed(undefined, 'mock-manager-token')).toBe(true);
    });

    test('canMutateTables decodifica el JWT real o aplica fallback seguro', () => {
      expect(canMutateTables(makeJwt({ role: 'ADMIN' }))).toBe(true);
      expect(canMutateTables(makeJwt({ role: 'MANAGER' }))).toBe(true);
      expect(canMutateTables(makeJwt({ role: 'STAFF' }))).toBe(false);
      expect(canMutateTables(makeJwt({ role: 'WAITER' }))).toBe(false);
      expect(canMutateTables(null)).toBe(false);
      expect(canMutateTables('mock-admin-token')).toBe(true);
    });
  });

  describe('getTableStatusInfo y useTablesData (contrato Q4 sin sondeo de 5 s)', () => {
    test('getTableStatusInfo mapea estados efectivos Q4 y mantiene compatibilidad con active/inactive', () => {
      expect(
        getTableStatusInfo(
          { tableId: 't1', label: 'Mesa 1', status: 'AVAILABLE', lifecycle: 'active', createdAt: '' },
          new Set()
        )
      ).toEqual({ label: 'Disponible', tone: 'ok', slotStatus: 'libre' });

      expect(
        getTableStatusInfo(
          { tableId: 't2', label: 'Mesa 2', status: 'OCCUPIED', lifecycle: 'active', createdAt: '' },
          new Set()
        )
      ).toEqual({ label: 'Ocupada', tone: 'error', slotStatus: 'ocupada' });

      expect(
        getTableStatusInfo(
          { tableId: 't3', label: 'Mesa 3', status: 'RESERVED', lifecycle: 'active', createdAt: '' },
          new Set()
        )
      ).toEqual({ label: 'Reservada', tone: 'warning', slotStatus: 'reservada' });

      expect(
        getTableStatusInfo(
          { tableId: 't4', label: 'Mesa 4', status: 'DISABLED', lifecycle: 'inactive', createdAt: '' },
          new Set(['t4'])
        )
      ).toEqual({ label: 'Deshabilitada', tone: 'neutral', slotStatus: 'deshabilitada' });

      // Compatibilidad legado
      expect(
        getTableStatusInfo(
          { tableId: 't5', label: 'Mesa 5', status: 'active', createdAt: '' },
          new Set()
        )
      ).toEqual({ label: 'Disponible', tone: 'ok', slotStatus: 'libre' });

      expect(
        getTableStatusInfo(
          { tableId: 't6', label: 'Mesa 6', status: 'inactive', createdAt: '' },
          new Set()
        )
      ).toEqual({ label: 'Deshabilitada', tone: 'neutral', slotStatus: 'deshabilitada' });
    });

    test('carga mesas y sesiones activas al montar, excluye deleted, no inicia sondeo de 5 s y refresca al invocar fetchTablesAndSessions', async () => {
      jest.useFakeTimers();
      const setIntervalSpy = jest.spyOn(global, 'setInterval');

      let callCount = 0;
      jest.spyOn(ApiClient, 'request').mockImplementation(async (url: string) => {
        if (url === '/v1/tables') {
          callCount += 1;
          return {
            status: 200,
            data: [
              {
                tableId: 'tbl-1',
                label: `Mesa ${callCount}`,
                status: 'AVAILABLE',
                lifecycle: 'active',
                zoneId: 'z-1',
                capacity: 4,
                createdAt: '2026-10-27T10:00:00Z',
              },
              {
                tableId: 'tbl-del',
                label: 'Mesa Borrada',
                status: 'DISABLED',
                lifecycle: 'deleted',
                createdAt: '2026-10-27T10:00:00Z',
              },
            ],
          };
        }
        if (url.startsWith('/v1/sessions')) {
          return {
            status: 200,
            data: callCount >= 2 ? [{ id: 's-1', tableId: 'tbl-1', status: 'active' }] : [],
          };
        }
        return { status: 200, data: {} };
      });

      const { result, unmount } = renderHook(() => useTablesData());

      await waitFor(() => {
        expect(result.current.tables).toHaveLength(1);
      });
      expect(result.current.tables[0].label).toBe('Mesa 1');
      expect(result.current.getTableStatus(result.current.tables[0]).label).toBe('Disponible');
      expect(setIntervalSpy).not.toHaveBeenCalled();

      // Avanzar 5s no dispara polling automático
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(callCount).toBe(1);

      // Refresco explícito (ej. por evento realtime)
      await act(async () => {
        await result.current.fetchTablesAndSessions(true);
      });

      await waitFor(() => {
        expect(result.current.tables[0].label).toBe('Mesa 2');
        expect(result.current.occupiedTableIds.has('tbl-1')).toBe(true);
        expect(result.current.getTableStatus(result.current.tables[0]).label).toBe('Ocupada');
      });

      unmount();
    });
  });
});
