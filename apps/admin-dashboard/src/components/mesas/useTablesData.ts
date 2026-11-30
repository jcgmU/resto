import { useState, useEffect, useCallback } from 'react';
import { ApiClient } from '../../lib/api';
import { deriveTableLifecycle, isTableDisabled } from '../../lib/tablesApi';
import type { TableItem, TableStatusInfo } from './types';

export function getTableStatusInfo(
  table: TableItem,
  occupiedTableIds: Set<string>,
  reservedTableIds?: Set<string>
): TableStatusInfo {
  const upperStatus = typeof table.status === 'string' ? table.status.trim().toUpperCase() : '';
  const disabled = isTableDisabled(table);

  if (disabled) {
    return {
      label: 'Deshabilitada',
      tone: 'neutral',
      slotStatus: 'deshabilitada',
    };
  }

  const isOccupied = occupiedTableIds.has(table.tableId) || upperStatus === 'OCCUPIED';
  if (isOccupied) {
    return {
      label: 'Ocupada',
      tone: 'error',
      slotStatus: 'ocupada',
    };
  }

  const isReserved =
    Boolean(reservedTableIds?.has(table.tableId)) || upperStatus === 'RESERVED';
  if (isReserved) {
    return {
      label: 'Reservada',
      tone: 'warning',
      slotStatus: 'reservada',
    };
  }

  return {
    label: 'Disponible',
    tone: 'ok',
    slotStatus: 'libre',
  };
}

export interface UseTablesDataOptions {
  autoFetch?: boolean;
}

export function useTablesData(options: UseTablesDataOptions = {}) {
  const { autoFetch = true } = options;
  const [tables, setTables] = useState<TableItem[]>([]);
  const [occupiedTableIds, setOccupiedTableIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTablesAndSessions = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setError(null);

      const [tablesRes, sessionsRes] = await Promise.all([
        ApiClient.request('/v1/tables', { method: 'GET' }),
        ApiClient.request('/v1/sessions?status=active', { method: 'GET' }).catch(() => ({
          data: [],
        })),
      ]);

      const rawTables = Array.isArray(tablesRes)
        ? tablesRes
        : tablesRes?.data?.tables ?? tablesRes?.data;
      if (Array.isArray(rawTables)) {
        const normalizedTables: TableItem[] = rawTables
          .map((t: any) => ({
            ...t,
            tableId: t.tableId || t.id,
            lifecycle: deriveTableLifecycle(t.status, t.lifecycle),
            capacity: t.capacity ?? 4,
          }))
          .filter((t) => t.lifecycle !== 'deleted' && t.status !== 'deleted');
        setTables(normalizedTables);
      } else {
        setTables([]);
      }

      const rawSessions = Array.isArray(sessionsRes)
        ? sessionsRes
        : sessionsRes?.data;
      if (Array.isArray(rawSessions)) {
        const occupied = new Set<string>();
        rawSessions.forEach((s: any) => {
          if (s.tableId && (s.status === 'active' || s.status === 'billRequested' || !s.status)) {
            occupied.add(s.tableId);
          }
        });
        setOccupiedTableIds(occupied);
      } else {
        setOccupiedTableIds(new Set());
      }
    } catch (err: any) {
      setError(err?.message || 'Error al cargar las mesas');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!autoFetch) return;
    fetchTablesAndSessions();
  }, [autoFetch, fetchTablesAndSessions]);

  const getTableStatus = useCallback(
    (table: TableItem, reservedTableIds?: Set<string>) =>
      getTableStatusInfo(table, occupiedTableIds, reservedTableIds),
    [occupiedTableIds]
  );

  return {
    tables,
    setTables,
    occupiedTableIds,
    loading,
    error,
    fetchTablesAndSessions,
    getTableStatus,
  };
}
