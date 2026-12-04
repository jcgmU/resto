"use client";
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  BentoCard,
  StatusChip,
  TabsPill,
  Skeleton,
  EmptyState,
  ErrorState,
  KpiDelta,
  FeatureGuard,
  Proximamente,
  getTableDisplayName,
  formatOrderNumber,
} from '@packages/ui-components';
import {
  TableDTO,
  ZoneDTO,
  ReservationDTO,
  OperatingMode,
  formatCOP,
  computeOrderOverdue,
} from '@packages/shared-types';
import { ApiClient } from '../../../lib/api';
import {
  fetchTables,
  createTable,
  deleteTable,
  staffOpenTableSession,
  fetchZones,
  createZone,
  updateZone,
  deleteZone,
  fetchTableQr,
  rotateTableQr,
} from '../../../lib/api/tables';
import {
  canMutateTables,
  deriveTableLifecycle,
  updateTablesBatch,
} from '../../../lib/tablesApi';
import {
  fetchReservations,
  createReservation,
  cancelReservation,
  seatReservation,
} from '../../../lib/api/reservations';
import {
  fetchTenantSettings,
  updateTenantSettings,
} from '../../../lib/api/settings';
import * as realtime from '../../../lib/realtime';
import type { TableItem } from '../../../components/mesas/types';
import { useTableSelection } from '../../../components/mesas/useTableSelection';
import { BulkActionBar } from '../../../components/mesas/BulkActionBar';
import { CreateTablesBatchModal } from '../../../components/mesas/CreateTablesBatchModal';
import { EditTableModal } from '../../../components/mesas/EditTableModal';
import { BatchEditModal } from '../../../components/mesas/BatchEditModal';
import { DeleteTablesDialog } from '../../../components/mesas/DeleteTablesDialog';
import { QrModal } from '../../../components/mesas/QrModal';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SessionItem {
  id?: string;
  sessionId?: string;
  tableId: string;
  status: string;
}

interface OrderItem {
  id: string;
  status: string;
  total?: number;
  tableId?: string;
  createdAt?: string;
  estimatedMinutes?: number | null;
  delayMinutes?: number | null;
  overdue?: boolean;
}

interface ServiceCallItem {
  id: string;
  tableId: string;
  note?: string;
  status: string;
  createdAt?: string;
}

function isDateToday(isoOrDateStr: string): boolean {
  try {
    const d = new Date(isoOrDateStr);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    return (
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear()
    );
  } catch {
    return false;
  }
}

function formatTableDisplayTitle(label: string): string {
  const trimmed = (label || '').trim();
  if (!trimmed) return 'Mesa';
  return /^\d+$/.test(trimmed) ? `Mesa ${trimmed}` : trimmed;
}

export default function DashboardPage() {
  const router = useRouter();
  const canManage = canMutateTables(ApiClient.token);

  // Datos principales
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tables, setTables] = useState<TableDTO[]>([]);
  const [zones, setZones] = useState<ZoneDTO[]>([]);
  const [reservations, setReservations] = useState<ReservationDTO[]>([]);
  const [activeSessions, setActiveSessions] = useState<SessionItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [serviceCalls, setServiceCalls] = useState<ServiceCallItem[]>([]);

  // Settings de tenant
  const [operatingMode, setOperatingMode] = useState<OperatingMode>('hybrid');
  const [estimatedPrepMinutes, setEstimatedPrepMinutes] = useState<number>(18);
  const lastPersistedSlaRef = useRef<number>(18);
  const [savingSettings, setSavingSettings] = useState(false);

  // Filtros
  const [tableFilter, setTableFilter] = useState<'TODAS' | 'LIBRES' | 'OCUPADAS' | 'RESERVADAS'>('TODAS');
  const [zoneFilter, setZoneFilter] = useState<string>('TODAS');

  // Modo gestión (solo ADMIN y MANAGER)
  const [managementMode, setManagementMode] = useState(false);
  const effectiveManagementMode = canManage && managementMode;
  const [showBatchCreateModal, setShowBatchCreateModal] = useState(false);
  const [showBatchEditModal, setShowBatchEditModal] = useState(false);
  const [tablesToDelete, setTablesToDelete] = useState<TableItem[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchActionError, setBatchActionError] = useState<string | null>(null);

  // Notificaciones / Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modal Crear Mesa individual
  const [showCreateTableModal, setShowCreateTableModal] = useState(false);
  const [newTableLabel, setNewTableLabel] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState<number>(4);
  const [newTableZoneId, setNewTableZoneId] = useState<string>('');
  const [createTableError, setCreateTableError] = useState<string | null>(null);
  const [submittingTable, setSubmittingTable] = useState(false);

  // Modal Editar Mesa individual
  const [editingTable, setEditingTable] = useState<TableItem | null>(null);

  // Modal Eliminar Mesa individual
  const [deletingTable, setDeletingTable] = useState<TableDTO | null>(null);
  const [deleteTableError, setDeleteTableError] = useState<string | null>(null);
  const [submittingDelete, setSubmittingDelete] = useState(false);

  // Modal Zonas
  const [showZonesModal, setShowZonesModal] = useState(false);
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneSortOrder, setNewZoneSortOrder] = useState<number>(0);
  const [newZoneStaffIds, setNewZoneStaffIds] = useState<string[]>([]);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [editZoneName, setEditZoneName] = useState('');
  const [editZoneStaffIds, setEditZoneStaffIds] = useState<string[]>([]);
  const [zoneActionError, setZoneActionError] = useState<string | null>(null);
  const [submittingZone, setSubmittingZone] = useState(false);
  const [availableWaiters, setAvailableWaiters] = useState<Array<{ id: string; displayName?: string; email: string }>>([]);

  // Modal Reservas
  const [showReservationModal, setShowReservationModal] = useState(false);
  const [resTableId, setResTableId] = useState('');
  const [resCustomerName, setResCustomerName] = useState('');
  const [resPhone, setResPhone] = useState('');
  const [resPartySize, setResPartySize] = useState<number>(2);
  const [resTime, setResTime] = useState('19:30');
  const [resNotes, setResNotes] = useState('');
  const [reservationError, setReservationError] = useState<string | null>(null);
  const [submittingReservation, setSubmittingReservation] = useState(false);

  // Modal QR
  const [activeTableQr, setActiveTableQr] = useState<TableDTO | null>(null);
  const [qrData, setQrData] = useState<{ url: string; pngDataUrl: string } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  // Modal Cambiar Mesa (R12)
  const [movingTableData, setMovingTableData] = useState<{
    sessionId: string;
    sourceTableId: string;
    sourceTableLabel: string;
  } | null>(null);
  const [targetMoveTableId, setTargetMoveTableId] = useState('');
  const [submittingMove, setSubmittingMove] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  const createTableModalRef = useRef<HTMLDivElement>(null);
  const deleteTableModalRef = useRef<HTMLDivElement>(null);
  const zonesModalRef = useRef<HTMLDivElement>(null);
  const reservationModalRef = useRef<HTMLDivElement>(null);
  const moveTableModalRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadAllData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const [
        tablesRes,
        zonesRes,
        reservationsRes,
        sessionsRes,
        settingsRes,
        ordersRes,
        callsRes,
      ] = await Promise.all([
        fetchTables(),
        fetchZones().catch(() => []),
        fetchReservations().catch(() => []),
        ApiClient.request('/v1/sessions?status=active'),
        fetchTenantSettings().catch(() => ({ operatingMode: 'hybrid' as OperatingMode, estimatedPrepMinutes: 18 })),
        ApiClient.request('/v1/orders').catch(() => []),
        ApiClient.request('/v1/service-calls?status=pending').catch(() => []),
      ]);

      const rawTablesList = Array.isArray(tablesRes)
        ? tablesRes
        : (tablesRes as any)?.data || [];
      const normalizedTables: TableDTO[] = rawTablesList
        .map((t: any) => ({
          ...t,
          tableId: t.tableId || t.id,
          lifecycle: deriveTableLifecycle(t.status, t.lifecycle),
          capacity: t.capacity ?? 4,
        }))
        .filter((t: TableDTO) => t.lifecycle !== 'deleted' && t.status !== 'deleted');
      setTables(normalizedTables);

      const normalizedZones: ZoneDTO[] = Array.isArray(zonesRes)
        ? zonesRes
        : (zonesRes as any)?.data || [];
      setZones(normalizedZones);

      const normalizedReservations: ReservationDTO[] = Array.isArray(reservationsRes)
        ? reservationsRes
        : (reservationsRes as any)?.data || [];
      setReservations(normalizedReservations);

      const sessionsData = Array.isArray(sessionsRes)
        ? sessionsRes
        : (sessionsRes as any)?.data || [];
      setActiveSessions(sessionsData);

      const ordersData = Array.isArray(ordersRes)
        ? ordersRes
        : (ordersRes as any)?.data || [];
      setOrders(ordersData);

      const callsData = Array.isArray(callsRes)
        ? callsRes
        : (callsRes as any)?.data || [];
      setServiceCalls(callsData);

      if (settingsRes) {
        if (settingsRes.operatingMode) setOperatingMode(settingsRes.operatingMode as OperatingMode);
        if (typeof settingsRes.estimatedPrepMinutes === 'number') {
          setEstimatedPrepMinutes(settingsRes.estimatedPrepMinutes);
          lastPersistedSlaRef.current = settingsRes.estimatedPrepMinutes;
        }
      }

      if (canMutateTables(ApiClient.token)) {
        ApiClient.request('/v1/identity/users')
          .then((usersRes) => {
            const list = Array.isArray(usersRes) ? usersRes : (usersRes as any)?.data || [];
            setAvailableWaiters(list.filter((u: any) => String(u.role || '').toUpperCase() === 'WAITER'));
          })
          .catch(() => {});
      }
    } catch (err: any) {
      setError(err?.message || 'Error al cargar los datos del dashboard');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadAllData({ silent: true });
      }
    };

    const handleFocus = () => {
      loadAllData({ silent: true });
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
    }

    let socket: any = null;
    const handleSocketReload = () => {
      loadAllData({ silent: true });
    };
    const token = ApiClient.token;
    if (token) {
      try {
        socket = realtime.connectOrdersSocket(token);
        socket.on('connect', handleSocketReload);
        socket.on('table:status-changed', handleSocketReload);
        socket.on('order:created', handleSocketReload);
        socket.on('order:status-changed', handleSocketReload);
        socket.on('session:checkout-completed', handleSocketReload);
        socket.on('service-call:created', handleSocketReload);
        socket.on('service-call:resolved', handleSocketReload);
      } catch {
        // Fallback gracefully
      }
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
      }
      if (socket) {
        try {
          socket.off?.('connect', handleSocketReload);
          socket.off?.('table:status-changed', handleSocketReload);
          socket.off?.('order:created', handleSocketReload);
          socket.off?.('order:status-changed', handleSocketReload);
          socket.off?.('session:checkout-completed', handleSocketReload);
          socket.off?.('service-call:created', handleSocketReload);
          socket.off?.('service-call:resolved', handleSocketReload);
          socket.disconnect();
        } catch {}
      }
    };
  }, [loadAllData]);

  // Manejo de foco y Escape en modales propios
  const attachModalKeyHandler = (
    ref: React.RefObject<HTMLDivElement | null>,
    onClose: () => void
  ) => {
    return (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && ref.current) {
        const nodes = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
  };

  useEffect(() => {
    if (!showCreateTableModal) return;
    const handler = attachModalKeyHandler(createTableModalRef, () => setShowCreateTableModal(false));
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [showCreateTableModal]);

  useEffect(() => {
    if (!deletingTable) return;
    const handler = attachModalKeyHandler(deleteTableModalRef, () => setDeletingTable(null));
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [deletingTable]);

  useEffect(() => {
    if (!showZonesModal) return;
    const handler = attachModalKeyHandler(zonesModalRef, () => setShowZonesModal(false));
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [showZonesModal]);

  useEffect(() => {
    if (!showReservationModal) return;
    const handler = attachModalKeyHandler(reservationModalRef, () => setShowReservationModal(false));
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [showReservationModal]);

  useEffect(() => {
    if (!movingTableData) return;
    const handler = attachModalKeyHandler(moveTableModalRef, () => setMovingTableData(null));
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [movingTableData]);

  // Sesiones activas y Reservas activas de hoy
  const activeSessionTableIds = useMemo(() => {
    const s = new Set<string>();
    activeSessions.forEach((sess) => {
      if (
        sess.tableId &&
        (sess.status === 'active' || sess.status === 'billRequested' || !sess.status)
      ) {
        s.add(sess.tableId);
      }
    });
    return s;
  }, [activeSessions]);

  const activeReservationsToday = useMemo(() => {
    return reservations.filter(
      (r) => r.status === 'active' && isDateToday(r.reservedFor)
    );
  }, [reservations]);

  const todayReservedTableIds = useMemo(() => {
    return new Set(activeReservationsToday.map((r) => r.tableId));
  }, [activeReservationsToday]);

  // Mapeo y estado de cada mesa (Q4 status + lifecycle)
  const enrichedTables = useMemo(() => {
    return tables.map((t) => {
      const lifecycle = deriveTableLifecycle(t.status, t.lifecycle);
      const upperStatus = typeof t.status === 'string' ? t.status.trim().toUpperCase() : '';
      const isDisabled =
        lifecycle === 'inactive' || upperStatus === 'DISABLED' || upperStatus === 'INACTIVE';
      const isOccupied = !isDisabled && (activeSessionTableIds.has(t.tableId) || upperStatus === 'OCCUPIED');
      const isReserved = !isDisabled && !isOccupied && (todayReservedTableIds.has(t.tableId) || upperStatus === 'RESERVED');

      let effectiveStatus: 'LIBRE' | 'OCUPADA' | 'RESERVADA' | 'DESHABILITADA' = 'LIBRE';
      if (isDisabled) effectiveStatus = 'DESHABILITADA';
      else if (isOccupied) effectiveStatus = 'OCUPADA';
      else if (isReserved) effectiveStatus = 'RESERVADA';

      const tableOrders = orders.filter(
        (o) => o.tableId === t.tableId && ['PLACED', 'IN_KITCHEN', 'READY'].includes(o.status)
      );
      const totalCop = tableOrders.reduce((sum, o) => sum + (o.total || 0), 0);

      const zoneObj = zones.find((z) => z.id === t.zoneId);
      const zoneName = zoneObj?.name || 'Salón Principal';

      return {
        ...t,
        lifecycle,
        effectiveStatus,
        capacity: t.capacity ?? 4,
        zoneName,
        currentBillCop: totalCop,
      };
    });
  }, [tables, activeSessionTableIds, todayReservedTableIds, zones, orders]);

  // Selección múltiple para Modo gestión
  const tableItems = useMemo<TableItem[]>(
    () =>
      tables.map((t) => ({
        ...t,
        createdAt: t.createdAt || '',
      })),
    [tables]
  );

  const {
    isSelected,
    toggleOne,
    clearSelection,
    toggleAllVisible,
    selectedCount,
    selectedTables,
  } = useTableSelection(tableItems);

  // Métricas para tarjetas superiores
  const metrics = useMemo(() => {
    const occupiedCount = enrichedTables.filter((t) => t.effectiveStatus === 'OCUPADA').length;
    const reservedCount = enrichedTables.filter((t) => t.effectiveStatus === 'RESERVADA').length;
    const availableCount = enrichedTables.filter((t) => t.effectiveStatus === 'LIBRE').length;
    const totalCount = enrichedTables.length || tables.length;
    return { occupiedCount, reservedCount, availableCount, totalCount };
  }, [enrichedTables, tables]);

  // Filtro de mesas
  const filteredTables = useMemo(() => {
    return enrichedTables.filter((t) => {
      const matchesStatus =
        tableFilter === 'TODAS' ||
        (tableFilter === 'LIBRES' && t.effectiveStatus === 'LIBRE') ||
        (tableFilter === 'OCUPADAS' && t.effectiveStatus === 'OCUPADA') ||
        (tableFilter === 'RESERVADAS' && t.effectiveStatus === 'RESERVADA');

      const matchesZone = zoneFilter === 'TODAS' || t.zoneId === zoneFilter || t.zoneName === zoneFilter;

      return matchesStatus && matchesZone;
    });
  }, [enrichedTables, tableFilter, zoneFilter]);

  const visibleTableIds = useMemo(
    () => filteredTables.map((t) => t.tableId),
    [filteredTables]
  );

  const allVisibleSelected =
    visibleTableIds.length > 0 && visibleTableIds.every((id) => isSelected(id));

  // Active orders count for KPI delta / operational metrics
  const activeOrders = useMemo(() => {
    return orders.filter((o) =>
      ['PLACED', 'IN_KITCHEN', 'READY'].includes(o.status)
    );
  }, [orders]);

  const activeOrdersCount = activeOrders.length;

  // Pedidos demorados / overdue (N20)
  const overdueOrders = useMemo(() => {
    const now = Date.now();
    return activeOrders.filter((o) => {
      if (o.overdue === true) return true;
      if (!o.createdAt) return false;
      return computeOrderOverdue(
        {
          status: o.status as any,
          createdAt: o.createdAt,
          estimatedMinutes: o.estimatedMinutes,
          delayMinutes: o.delayMinutes,
        },
        now,
        estimatedPrepMinutes
      );
    });
  }, [activeOrders, estimatedPrepMinutes]);

  // Cambiar modo de operación (solo A/M)
  const handleToggleOperatingMode = async () => {
    if (!canManage) return;
    const newMode: OperatingMode = operatingMode === 'hybrid' ? 'waiter_only' : 'hybrid';
    setOperatingMode(newMode);
    try {
      setSavingSettings(true);
      await updateTenantSettings({ operatingMode: newMode });
      showToast(
        newMode === 'hybrid'
          ? 'Modo Híbrido activado (QR + Meseros)'
          : 'Modo Solo Meseros activado (QR inactivo)'
      );
    } catch (err: any) {
      showToast(err?.message || 'Error al actualizar modo de operación');
      setOperatingMode(operatingMode);
    } finally {
      setSavingSettings(false);
    }
  };

  // Cambiar SLA (solo A/M)
  const handleSlaChange = (newVal: number) => {
    if (!canManage) return;
    setEstimatedPrepMinutes(newVal);
  };

  const handleSlaCommit = async (newVal: number) => {
    if (!canManage || newVal === lastPersistedSlaRef.current) return;
    try {
      await updateTenantSettings({ estimatedPrepMinutes: newVal });
      lastPersistedSlaRef.current = newVal;
      showToast(`Tiempo SLA actualizado a ${newVal} min`);
    } catch (err: any) {
      showToast(err?.message || 'Error al actualizar SLA');
    }
  };

  // Acciones operativas de mesa
  const handleOcuparMesa = async (tableId: string, label: string) => {
    try {
      await staffOpenTableSession(tableId);
      showToast(`Mesa ${label} ocupada correctamente`);
      await loadAllData({ silent: true });
    } catch (err: any) {
      showToast(err?.message || 'Error al ocupar mesa');
    }
  };

  const handleClienteLlego = async (tableId: string, label: string) => {
    try {
      const res = activeReservationsToday.find((r) => r.tableId === tableId);
      if (res) {
        await seatReservation(res.id);
        showToast(`Cliente llegó: Mesa ${label} ocupada`);
      } else {
        await staffOpenTableSession(tableId);
        showToast(`Mesa ${label} ocupada`);
      }
      await loadAllData({ silent: true });
    } catch (err: any) {
      showToast(err?.message || 'Error al sentar cliente');
    }
  };

  const handleCancelarReserva = async (tableId: string) => {
    try {
      const res = activeReservationsToday.find((r) => r.tableId === tableId);
      if (res) {
        await cancelReservation(res.id);
        showToast('Reserva cancelada');
        await loadAllData({ silent: true });
      }
    } catch (err: any) {
      showToast(err?.message || 'Error al cancelar reserva');
    }
  };

  const handleCobrarMesa = (tableId?: string) => {
    if (tableId) {
      router.push('/checkout?tableId=' + tableId);
    } else {
      router.push('/checkout');
    }
  };

  // Cambio de Mesa (R12)
  const handleOpenMoveTable = (tableId: string, label: string) => {
    const session = activeSessions.find(
      (s) =>
        (s.tableId === tableId || (s as any).id === tableId) &&
        (s.status === 'active' || s.status === 'billRequested')
    );
    if (!session) {
      showToast('No se encontró sesión activa en esta mesa');
      return;
    }
    const sId = session.sessionId || session.id;
    if (!sId) {
      showToast('No se encontró sesión activa en esta mesa');
      return;
    }
    setMovingTableData({
      sessionId: sId,
      sourceTableId: tableId,
      sourceTableLabel: label,
    });
    setTargetMoveTableId('');
    setMoveError(null);
  };

  const handleConfirmMoveTable = async () => {
    if (!movingTableData || !targetMoveTableId) return;
    setSubmittingMove(true);
    setMoveError(null);
    try {
      await ApiClient.request(`/v1/sessions/${movingTableData.sessionId}/move`, {
        method: 'POST',
        body: JSON.stringify({ targetTableId: targetMoveTableId }),
      });
      showToast(`Mesa ${movingTableData.sourceTableLabel} cambiada con éxito`);
      setMovingTableData(null);
      setTargetMoveTableId('');
      await loadAllData({ silent: true });
    } catch (err: any) {
      setMoveError(err?.message || 'Error al cambiar mesa');
    } finally {
      setSubmittingMove(false);
    }
  };

  const availableMoveTables = useMemo(() => {
    return tables.filter((t) => {
      const lifecycle = deriveTableLifecycle(t.status, t.lifecycle);
      const isDisabled =
        lifecycle === 'inactive' || t.status === 'DISABLED' || t.status === 'inactive';
      const isOccupied = activeSessionTableIds.has(t.tableId) || t.status === 'OCCUPIED';
      const isCurrent = movingTableData ? t.tableId === movingTableData.sourceTableId : false;
      return !isOccupied && !isCurrent && !isDisabled;
    });
  }, [tables, activeSessionTableIds, movingTableData]);

  // Acciones de gestión (solo A/M)
  const handleToggleManagementMode = () => {
    if (!canManage) return;
    setManagementMode((prev) => {
      if (prev) {
        clearSelection();
        setBatchActionError(null);
      }
      return !prev;
    });
  };

  const handleQuickBatchStatus = async (status: 'AVAILABLE' | 'DISABLED') => {
    if (!canManage || selectedTables.length === 0 || batchBusy) return;
    setBatchBusy(true);
    setBatchActionError(null);
    try {
      await updateTablesBatch(
        selectedTables.map((t) => ({ tableId: t.tableId, status }))
      );
      const count = selectedTables.length;
      await loadAllData({ silent: true });
      clearSelection();
      showToast(
        status === 'AVAILABLE'
          ? `${count} mesa(s) activadas`
          : `${count} mesa(s) deshabilitadas`
      );
    } catch (err: any) {
      setBatchActionError(err?.message || 'Error al actualizar mesas en lote');
    } finally {
      setBatchBusy(false);
    }
  };

  // CRUD Mesas individual
  const handleOpenCreateTable = () => {
    if (!canManage) return;
    setNewTableLabel('');
    setNewTableCapacity(4);
    setNewTableZoneId(zones[0]?.id || '');
    setCreateTableError(null);
    setShowCreateTableModal(true);
  };

  const handleSubmitCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!newTableLabel.trim()) {
      setCreateTableError('Ingresa un número o nombre para la mesa');
      return;
    }
    if (zones.length > 0 && !newTableZoneId.trim()) {
      setCreateTableError('Selecciona una zona para la mesa');
      return;
    }
    setSubmittingTable(true);
    setCreateTableError(null);
    try {
      await createTable({
        label: newTableLabel.trim(),
        capacity: Number(newTableCapacity) || 4,
        zoneId: newTableZoneId || undefined,
        status: 'AVAILABLE',
      });
      setShowCreateTableModal(false);
      showToast(`Mesa ${newTableLabel.trim()} creada`);
      await loadAllData({ silent: true });
    } catch (err: any) {
      setCreateTableError(err?.message || 'Error al crear la mesa');
    } finally {
      setSubmittingTable(false);
    }
  };

  const handleConfirmDeleteTable = async () => {
    if (!canManage || !deletingTable) return;
    setSubmittingDelete(true);
    setDeleteTableError(null);
    try {
      await deleteTable(deletingTable.tableId);
      const deletedLabel = deletingTable.label;
      setDeletingTable(null);
      showToast(`Mesa ${deletedLabel} eliminada`);
      await loadAllData({ silent: true });
    } catch (err: any) {
      if (err?.code === 'TABLE_HAS_ACTIVE_SESSION') {
        setDeleteTableError('No se puede eliminar una mesa con sesión activa');
      } else if (err?.code === 'TABLE_HAS_ACTIVE_RESERVATION') {
        setDeleteTableError('No se puede eliminar una mesa con reserva activa');
      } else {
        setDeleteTableError(err?.message || 'Error al eliminar mesa');
      }
    } finally {
      setSubmittingDelete(false);
    }
  };

  // QR
  const handleViewQr = async (table: TableDTO) => {
    setActiveTableQr(table);
    setQrData(null);
    setQrError(null);
    setQrLoading(true);
    try {
      const res = await fetchTableQr(table.tableId);
      setQrData(res);
    } catch (err: any) {
      setQrError(err?.message || 'Error al cargar el código QR');
    } finally {
      setQrLoading(false);
    }
  };

  const handleRotateQrCode = async (table: TableItem) => {
    if (!canManage) return;
    setQrLoading(true);
    setQrError(null);
    try {
      const res = await rotateTableQr(table.tableId);
      setQrData(res);
      showToast('Código QR rotado correctamente');
    } catch (err: any) {
      setQrError(err?.message || 'Error al rotar código QR');
    } finally {
      setQrLoading(false);
    }
  };

  // CRUD Zonas
  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !newZoneName.trim()) return;
    setSubmittingZone(true);
    setZoneActionError(null);
    try {
      await createZone({
        name: newZoneName.trim(),
        sortOrder: Number(newZoneSortOrder) || 0,
        staffIds: newZoneStaffIds,
      });
      setNewZoneName('');
      setNewZoneSortOrder(0);
      setNewZoneStaffIds([]);
      showToast('Zona creada');
      await loadAllData({ silent: true });
    } catch (err: any) {
      setZoneActionError(err?.message || 'Error al crear zona');
    } finally {
      setSubmittingZone(false);
    }
  };

  const handleUpdateZone = async (zoneId: string) => {
    if (!canManage || !editZoneName.trim()) return;
    setSubmittingZone(true);
    setZoneActionError(null);
    try {
      await updateZone(zoneId, {
        name: editZoneName.trim(),
        staffIds: editZoneStaffIds,
      });
      setEditingZoneId(null);
      setEditZoneStaffIds([]);
      showToast('Zona actualizada');
      await loadAllData({ silent: true });
    } catch (err: any) {
      setZoneActionError(err?.message || 'Error al actualizar zona');
    } finally {
      setSubmittingZone(false);
    }
  };

  const handleDeleteZone = async (zoneId: string) => {
    if (!canManage) return;
    setSubmittingZone(true);
    setZoneActionError(null);
    try {
      await deleteZone(zoneId);
      showToast('Zona eliminada');
      await loadAllData({ silent: true });
    } catch (err: any) {
      setZoneActionError(err?.message || 'Error al eliminar zona');
    } finally {
      setSubmittingZone(false);
    }
  };

  // Modal Reserva
  const handleOpenReservation = (tableId?: string) => {
    setResTableId(tableId || (tables[0]?.tableId ?? ''));
    setResCustomerName('');
    setResPhone('');
    setResPartySize(2);
    setResTime('19:30');
    setResNotes('');
    setReservationError(null);
    setShowReservationModal(true);
  };

  const handleSubmitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resCustomerName.trim() || !resTableId) {
      setReservationError('Nombre del cliente y mesa son requeridos');
      return;
    }
    setSubmittingReservation(true);
    setReservationError(null);
    try {
      const now = new Date();
      const [h, m] = resTime.split(':').map(Number);
      const localDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        h,
        m,
        0,
        0
      );
      const reservedFor = localDate.toISOString();

      await createReservation({
        tableId: resTableId,
        customerName: resCustomerName.trim(),
        phone: resPhone.trim(),
        partySize: Number(resPartySize) || 2,
        reservedFor,
        notes: resNotes.trim() || undefined,
      });

      setShowReservationModal(false);
      showToast(`Reserva confirmada para ${resCustomerName}`);
      await loadAllData({ silent: true });
    } catch (err: any) {
      setReservationError(err?.message || 'Error al crear la reserva');
    } finally {
      setSubmittingReservation(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '24px' }}>
          <BentoCard style={{ backgroundColor: 'var(--bento-card-bg-solid)', padding: '24px', minHeight: '140px' }}>
            <Skeleton height="72px" />
          </BentoCard>
          <BentoCard style={{ backgroundColor: 'var(--bento-card-bg-solid)', padding: '24px', minHeight: '140px' }}>
            <Skeleton height="72px" />
          </BentoCard>
          <BentoCard style={{ backgroundColor: 'var(--bento-card-bg-solid)', padding: '24px', minHeight: '140px' }}>
            <Skeleton height="72px" />
          </BentoCard>
        </div>
        <BentoCard style={{ backgroundColor: 'var(--bento-card-bg-solid)', padding: '24px' }}>
          <Skeleton height="28px" width="180px" style={{ marginBottom: '16px' }} />
          <Skeleton height="180px" />
        </BentoCard>
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        title="Error al cargar dashboard"
        message={error}
        onRetry={() => loadAllData()}
        retryLabel="Reintentar"
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      {/* Toast flotante */}
      {toastMessage && (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1100,
            backgroundColor: 'var(--bento-overlay-dark)',
            color: 'var(--bento-card-bg-solid)',
            padding: '10px 24px',
            borderRadius: '9999px',
            fontSize: '0.875rem',
            boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255,255,255,0.1)',
            fontWeight: 400,
          }}
        >
          {toastMessage}
        </div>
      )}

      {/* Cabecera de Resumen con Toggle de Modo de Operación */}
      <section
        aria-label="Cabecera y modo de operación"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '1.75rem',
              fontWeight: 300,
              fontFamily: 'var(--bento-font-heading)',
              color: 'var(--bento-text)',
              letterSpacing: '-0.02em',
            }}
          >
            Resumen Operativo
          </h1>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
            Estado de mesas en vivo, métricas de atención y reservas del día
          </p>
        </div>

        {/* Toggle de Modo de Operación */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-muted)', textTransform: 'uppercase' }}>
            Modo de Operación:
          </span>
          <button
            type="button"
            data-testid="operating-mode-toggle"
            aria-label="Toggle Modo de Operación"
            onClick={handleToggleOperatingMode}
            disabled={!canManage || savingSettings}
            style={{
              padding: '8px 16px',
              borderRadius: 'var(--bento-pill-radius)',
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: !canManage ? 'default' : savingSettings ? 'wait' : 'pointer',
              opacity: !canManage ? 0.75 : 1,
              transition: 'all 0.2s ease',
              border: '1px solid',
              backgroundColor: operatingMode === 'hybrid' ? 'var(--bento-card-bg-solid)' : 'var(--bento-primary)',
              borderColor: operatingMode === 'hybrid' ? 'var(--bento-border)' : 'var(--bento-primary)',
              color: operatingMode === 'hybrid' ? 'var(--bento-text)' : 'var(--bento-card-bg-solid)',
              boxShadow: 'var(--bento-card-shadow)',
              minHeight: '40px',
            }}
          >
            {operatingMode === 'hybrid' ? 'Híbrido (QR + Meseros)' : 'Solo Meseros (QR Inactivo)'}
          </button>
        </div>
      </section>

      {/* 1. Resumen Operativo: tarjetas métricas superiores */}
      <section aria-label="Indicadores clave de rendimiento">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '24px',
            alignItems: 'stretch',
          }}
        >
          {/* Tarjeta 1: Mesas Ocupadas */}
          <BentoCard
            style={{
              backgroundColor: 'var(--bento-card-bg)',
              padding: '24px',
              position: 'relative',
              overflow: 'hidden',
              minHeight: '140px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '6px',
                height: '100%',
                backgroundColor: 'var(--bento-status-occupied)',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--bento-text-muted)' }}>
                  Mesas Ocupadas
                </p>
              </div>
              <span
                style={{
                  backgroundColor: 'var(--bento-status-occupied-bg)',
                  color: 'var(--bento-danger-text)',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                }}
              >
                Activas
              </span>
            </div>
            <div style={{ marginTop: '8px' }}>
              <KpiDelta
                label="Mesas Activas"
                value={String(metrics.occupiedCount)}
                delta={metrics.occupiedCount > 0 ? `${metrics.occupiedCount} en sala` : 'sin mesas'}
                trend={metrics.occupiedCount > 0 ? 'up' : 'neutral'}
                context={
                  metrics.totalCount > 0
                    ? `de ${metrics.totalCount} mesas configuradas`
                    : 'sin mesas configuradas'
                }
              />
            </div>
          </BentoCard>

          {/* Tarjeta 2: Mesas Libres y Reservadas (Disponibilidad) */}
          <BentoCard
            style={{
              backgroundColor: 'var(--bento-card-bg)',
              padding: '24px',
              position: 'relative',
              overflow: 'hidden',
              minHeight: '140px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '6px',
                height: '100%',
                backgroundColor: 'var(--bento-status-available)',
              }}
            />
            <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--bento-text-muted)' }}>
              Disponibilidad
            </p>
            <div style={{ display: 'flex', gap: '24px', margin: '8px 0' }}>
              <div>
                <span style={{ fontSize: '1.25rem', fontWeight: 500, color: 'var(--bento-status-available-text)' }}>
                  {metrics.availableCount} Libres
                </span>
              </div>
              <div>
                <span style={{ fontSize: '1.25rem', fontWeight: 500, color: 'var(--bento-status-reserved-soft-text)' }}>
                  {metrics.reservedCount} Reservas
                </span>
              </div>
            </div>
            <KpiDelta
              label="Pedidos Activos"
              value={String(activeOrdersCount)}
              delta={activeOrdersCount > 0 ? `${activeOrdersCount} en curso` : 'al día'}
              trend={activeOrdersCount > 0 ? 'up' : 'neutral'}
              context="en preparación y sala"
            />
          </BentoCard>

          {/* Tarjeta 3: Tiempo Límite Estimado (SLA) interactivo */}
          <BentoCard
            style={{
              backgroundColor: 'var(--bento-card-bg)',
              padding: '24px',
              position: 'relative',
              overflow: 'hidden',
              minHeight: '140px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--bento-text-muted)' }}>
                  Tiempo Límite Estimado
                </p>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.6875rem', color: 'var(--bento-text-muted)' }}>
                  Umbral de aviso en cocina y SLA
                </p>
              </div>
              <span
                style={{
                  backgroundColor: 'var(--bento-card-bg-solid)',
                  border: '1px solid var(--bento-border)',
                  color: 'var(--bento-text)',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                }}
              >
                {estimatedPrepMinutes} min
              </span>
            </div>

            <div style={{ margin: '16px 0 8px 0' }}>
              <input
                type="range"
                min={5}
                max={120}
                value={estimatedPrepMinutes}
                disabled={!canManage}
                aria-label="Tiempo Límite Estimado (SLA)"
                onChange={(e) => handleSlaChange(Number(e.target.value))}
                onMouseUp={(e) => handleSlaCommit(Number((e.target as HTMLInputElement).value))}
                onTouchEnd={(e) => handleSlaCommit(Number((e.target as HTMLInputElement).value))}
                onBlur={(e) => handleSlaCommit(Number((e.target as HTMLInputElement).value))}
                style={{
                  width: '100%',
                  accentColor: 'var(--bento-primary)',
                  cursor: canManage ? 'pointer' : 'default',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', color: 'var(--bento-text-muted)' }}>
                <span>5m</span>
                <span>60m</span>
                <span>120m</span>
              </div>
            </div>
          </BentoCard>

          {/* Tarjeta 4: Pedidos Demorados (N20) */}
          <BentoCard
            data-testid="overdue-orders-card"
            style={{
              backgroundColor: 'var(--bento-card-bg)',
              padding: '24px',
              position: 'relative',
              overflow: 'hidden',
              minHeight: '140px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '6px',
                height: '100%',
                backgroundColor: overdueOrders.length > 0 ? 'var(--bento-status-occupied)' : 'var(--bento-status-available)',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--bento-text-muted)' }}>
                  Pedidos demorados
                </p>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.6875rem', color: 'var(--bento-text-muted)' }}>
                  Exceden el SLA de cocina ({estimatedPrepMinutes}m)
                </p>
              </div>
              <span
                style={{
                  backgroundColor: overdueOrders.length > 0 ? 'var(--bento-status-occupied-bg)' : 'var(--bento-status-available-bg)',
                  color: overdueOrders.length > 0 ? 'var(--bento-danger-text)' : 'var(--bento-status-available-text)',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {overdueOrders.length}
              </span>
            </div>

            <div style={{ marginTop: '12px' }}>
              {overdueOrders.length === 0 ? (
                <div style={{ fontSize: '0.8125rem', color: 'var(--bento-text-muted)' }}>
                  Todos los pedidos marchan a tiempo.
                </div>
              ) : (
                <ul
                  data-testid="overdue-orders-list"
                  style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    maxHeight: '120px',
                    overflowY: 'auto',
                  }}
                >
                  {overdueOrders.map((o) => {
                    const elapsed = o.createdAt
                      ? Math.max(0, Math.floor((Date.now() - new Date(o.createdAt).getTime()) / 60000))
                      : 0;
                    const tableDisplay = getTableDisplayName(o.tableId, tables);
                    return (
                      <li
                        key={o.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.75rem',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          backgroundColor: 'var(--bento-subtle)',
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--bento-text)' }}>
                          {tableDisplay} • {formatOrderNumber(o.id)}
                        </span>
                        <span style={{ color: 'var(--bento-danger-text)', fontWeight: 600 }}>
                          +{elapsed}m
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </BentoCard>
        </div>

        {/* FeatureGuard opcional para analíticas */}
        <FeatureGuard
          flag="analytics"
          fallback={null}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '24px', marginTop: '24px' }}>
            <BentoCard style={{ backgroundColor: 'var(--bento-card-bg-solid)', padding: '24px', minHeight: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Proximamente featureName="Ventas del Día" />
            </BentoCard>
            <BentoCard style={{ backgroundColor: 'var(--bento-card-bg-solid)', padding: '24px', minHeight: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Proximamente featureName="Ticket Promedio" />
            </BentoCard>
          </div>
        </FeatureGuard>
      </section>

      {/* 2. Plano de Mesas con Filtros, Modo gestión (A/M) y CRUD */}
      <section aria-label="Plano de mesas">
        <BentoCard style={{ backgroundColor: 'var(--bento-panel-bg)', padding: '24px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: '1.25rem',
                  fontWeight: 600,
                  fontFamily: 'var(--bento-font-heading)',
                  color: 'var(--bento-text)',
                }}
              >
                Plano de Mesas
              </h2>

              {/* Filtro por Zona */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <label htmlFor="zone-filter-select" style={{ fontSize: '0.8125rem', color: 'var(--bento-text-muted)' }}>
                  Zona:
                </label>
                <select
                  id="zone-filter-select"
                  aria-label="Filtrar por Zona"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 'var(--bento-inner-radius)',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-card-bg-solid)',
                    fontSize: '0.8125rem',
                    color: 'var(--bento-text)',
                    outline: 'none',
                  }}
                >
                  <option value="TODAS">Todas las Zonas</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              {/* Filtro de Estado TabsPill */}
              <TabsPill
                tabs={[
                  { id: 'TODAS', label: 'TODAS' },
                  { id: 'LIBRES', label: 'LIBRES' },
                  { id: 'OCUPADAS', label: 'OCUPADAS' },
                  { id: 'RESERVADAS', label: 'RESERVADAS' },
                ]}
                value={tableFilter}
                onChange={(val) => setTableFilter(val as any)}
                ariaLabel="Filtrar mesas por estado"
              />

              {/* Controles de gestión (solo ADMIN y MANAGER) */}
              {canManage && (
                <>
                  <button
                    type="button"
                    data-testid="management-mode-toggle"
                    aria-pressed={effectiveManagementMode}
                    onClick={handleToggleManagementMode}
                    style={{
                      padding: '8px 14px',
                      backgroundColor: effectiveManagementMode
                        ? 'var(--bento-accent-strong)'
                        : 'var(--bento-card-bg-solid)',
                      color: effectiveManagementMode
                        ? 'var(--bento-card-bg-solid)'
                        : 'var(--bento-text)',
                      border: effectiveManagementMode
                        ? '1px solid var(--bento-accent-strong)'
                        : '1px solid var(--bento-border)',
                      borderRadius: 'var(--bento-pill-radius)',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      minHeight: '36px',
                      fontFamily: 'var(--bento-font-body)',
                    }}
                  >
                    Modo gestión
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowZonesModal(true)}
                    style={{
                      padding: '8px 14px',
                      backgroundColor: 'var(--bento-card-bg-solid)',
                      color: 'var(--bento-text)',
                      border: '1px solid var(--bento-border)',
                      borderRadius: 'var(--bento-pill-radius)',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      minHeight: '36px',
                    }}
                  >
                    Zonas
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenCreateTable}
                    style={{
                      padding: '8px 16px',
                      backgroundColor: 'var(--bento-primary)',
                      color: 'var(--bento-card-bg-solid)',
                      borderRadius: 'var(--bento-pill-radius)',
                      border: '1px solid var(--bento-primary)',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      boxShadow: 'var(--bento-card-shadow)',
                      minHeight: '36px',
                    }}
                  >
                    + Nueva Mesa
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Barra de herramientas de Modo gestión (solo A/M) */}
          {effectiveManagementMode && (
            <div
              data-testid="management-mode-toolbar"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '12px 16px',
                marginBottom: '16px',
                backgroundColor: 'var(--bento-card-bg)',
                borderRadius: 'var(--bento-inner-radius)',
                border: '1px solid var(--bento-border)',
              }}
            >
              <span
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--bento-text-strong)',
                }}
              >
                Modo gestión activo: selecciona mesas para editarlas o eliminarlas en lote
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {filteredTables.length > 0 && selectedCount === 0 && (
                  <button
                    type="button"
                    onClick={() => toggleAllVisible(visibleTableIds)}
                    style={{
                      minHeight: '36px',
                      padding: '0 14px',
                      backgroundColor: 'var(--bento-card-bg-solid)',
                      color: 'var(--bento-text)',
                      border: '1px solid var(--bento-border)',
                      borderRadius: 'var(--bento-pill-radius)',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontFamily: 'var(--bento-font-body)',
                    }}
                  >
                    Seleccionar todas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBatchCreateModal(true)}
                  style={{
                    minHeight: '36px',
                    padding: '0 14px',
                    backgroundColor: 'var(--bento-primary)',
                    color: 'var(--bento-card-bg-solid)',
                    border: '1px solid var(--bento-primary)',
                    borderRadius: 'var(--bento-pill-radius)',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'var(--bento-font-body)',
                  }}
                >
                  Crear en lote
                </button>
              </div>
            </div>
          )}

          {/* Barra de acciones en lote */}
          {effectiveManagementMode && selectedCount > 0 && (
            <BulkActionBar
              selectedCount={selectedCount}
              totalCount={visibleTableIds.length}
              allSelected={allVisibleSelected}
              busy={batchBusy}
              onToggleSelectAll={() => toggleAllVisible(visibleTableIds)}
              onClearSelection={clearSelection}
              onActivateSelected={() => handleQuickBatchStatus('AVAILABLE')}
              onDeactivateSelected={() => handleQuickBatchStatus('DISABLED')}
              onBatchEditSelected={() => setShowBatchEditModal(true)}
              onDeleteSelected={() => setTablesToDelete(selectedTables)}
            />
          )}

          {batchActionError && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                backgroundColor: 'var(--bento-note-item-bg)',
                color: 'var(--bento-status-occupied-text)',
                border: '1px solid var(--bento-status-occupied)',
                borderRadius: 'var(--bento-inner-radius)',
                marginBottom: '16px',
                fontSize: '0.875rem',
              }}
            >
              {batchActionError}
            </div>
          )}

          {/* Grid de Mesas */}
          {filteredTables.length === 0 ? (
            <EmptyState
              title="No hay mesas en este filtro"
              description="Cambia el filtro de estado o zona para ver más mesas, o crea una nueva mesa."
            />
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                gap: '16px',
              }}
            >
              {filteredTables.map((t) => {
                const statusDotColor =
                  t.effectiveStatus === 'LIBRE'
                    ? 'var(--bento-status-available)'
                    : t.effectiveStatus === 'OCUPADA'
                    ? 'var(--bento-status-occupied)'
                    : t.effectiveStatus === 'RESERVADA'
                    ? 'var(--bento-status-reserved)'
                    : 'var(--bento-status-disabled)';

                const statusLabel =
                  t.effectiveStatus === 'LIBRE'
                    ? 'Libre'
                    : t.effectiveStatus === 'OCUPADA'
                    ? 'Ocupada'
                    : t.effectiveStatus === 'RESERVADA'
                    ? 'Reservada'
                    : 'Deshabilitada';

                const chipTone =
                  t.effectiveStatus === 'LIBRE'
                    ? ('ok' as const)
                    : t.effectiveStatus === 'OCUPADA'
                    ? ('error' as const)
                    : t.effectiveStatus === 'RESERVADA'
                    ? ('warning' as const)
                    : ('neutral' as const);

                const tableTitle = formatTableDisplayTitle(t.label);
                const selected = effectiveManagementMode && isSelected(t.tableId);

                return (
                  <div
                    key={t.tableId}
                    data-testid={`table-card-${t.tableId}`}
                    style={{
                      backgroundColor: 'var(--bento-card-bg-solid)',
                      borderRadius: 'var(--bento-card-radius)',
                      padding: '16px',
                      border: selected
                        ? '2px solid var(--bento-primary)'
                        : '1px solid var(--bento-border)',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      minHeight: '160px',
                    }}
                  >
                    <div>
                      {/* Cabecera tarjeta */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {effectiveManagementMode && (
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleOne(t.tableId)}
                              aria-label={`Seleccionar ${tableTitle}`}
                            />
                          )}
                          <span style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--bento-text)' }}>
                            {tableTitle}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: '10px',
                              height: '10px',
                              borderRadius: '50%',
                              backgroundColor: statusDotColor,
                              boxShadow: '0 0 4px rgba(0,0,0,0.1)',
                            }}
                          />
                          <StatusChip label={statusLabel} tone={chipTone} />
                        </div>
                      </div>

                      {/* Subtítulo: N Puestos • Zona */}
                      <p style={{ margin: '4px 0 8px 0', fontSize: '0.8125rem', color: 'var(--bento-text-muted)' }}>
                        {t.capacity} Puestos • {t.zoneName}
                      </p>

                      {/* Consumo si está ocupada */}
                      {t.effectiveStatus === 'OCUPADA' && (
                        <p style={{ margin: '6px 0 0 0', fontSize: '0.9375rem', fontWeight: 600, color: 'var(--bento-text)' }}>
                          {formatCOP(t.currentBillCop)}
                        </p>
                      )}
                    </div>

                    {/* Acciones por estado */}
                    <div
                      style={{
                        marginTop: '16px',
                        paddingTop: '12px',
                        borderTop: '1px solid var(--bento-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {t.effectiveStatus === 'LIBRE' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOcuparMesa(t.tableId, t.label)}
                              style={{
                                flex: 1,
                                padding: '6px 10px',
                                backgroundColor: 'var(--bento-subtle)',
                                color: 'var(--bento-text)',
                                border: '1px solid var(--bento-border)',
                                borderRadius: 'var(--bento-inner-radius)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Ocupar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenReservation(t.tableId)}
                              style={{
                                flex: 1,
                                padding: '6px 10px',
                                backgroundColor: 'var(--bento-status-reserved-bg)',
                                color: 'var(--bento-status-reserved-text)',
                                border: '1px solid var(--bento-status-reserved)',
                                borderRadius: 'var(--bento-inner-radius)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Reservar
                            </button>
                          </>
                        )}

                        {t.effectiveStatus === 'OCUPADA' && (
                          <div style={{ display: 'flex', gap: '8px', width: '100%' }}>
                            <button
                              type="button"
                              onClick={() => handleCobrarMesa(t.tableId)}
                              style={{
                                flex: 1,
                                padding: '8px 12px',
                                backgroundColor: 'var(--bento-primary)',
                                color: 'var(--bento-card-bg-solid)',
                                border: 'none',
                                borderRadius: 'var(--bento-inner-radius)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Cobrar y liberar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenMoveTable(t.tableId, t.label)}
                              style={{
                                padding: '8px 12px',
                                backgroundColor: 'var(--bento-subtle)',
                                color: 'var(--bento-text)',
                                border: '1px solid var(--bento-border)',
                                borderRadius: 'var(--bento-inner-radius)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Cambiar
                            </button>
                          </div>
                        )}

                        {t.effectiveStatus === 'RESERVADA' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleClienteLlego(t.tableId, t.label)}
                              style={{
                                flex: 1,
                                padding: '6px 10px',
                                backgroundColor: 'var(--bento-subtle)',
                                color: 'var(--bento-text)',
                                border: '1px solid var(--bento-border)',
                                borderRadius: 'var(--bento-inner-radius)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Cliente Llegó
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelarReserva(t.tableId)}
                              style={{
                                flex: 1,
                                padding: '6px 10px',
                                backgroundColor: 'var(--bento-card-bg-solid)',
                                color: 'var(--bento-text-muted)',
                                border: '1px solid var(--bento-border)',
                                borderRadius: 'var(--bento-inner-radius)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>

                      {/* Acciones de gestión secundaria (Ver QR para todos; Editar/Eliminar solo A/M) */}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => handleViewQr(t)}
                          style={{
                            background: 'none',
                            border: 'none',
                            fontSize: '0.6875rem',
                            color: 'var(--bento-text)',
                            cursor: 'pointer',
                            textDecoration: 'underline',
                          }}
                        >
                          Ver QR
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTable({
                                  ...t,
                                  createdAt: t.createdAt || '',
                                })
                              }
                              style={{
                                background: 'none',
                                border: 'none',
                                fontSize: '0.6875rem',
                                color: 'var(--bento-text-muted)',
                                cursor: 'pointer',
                                textDecoration: 'underline',
                              }}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTable(t)}
                              style={{
                                background: 'none',
                                border: 'none',
                                fontSize: '0.6875rem',
                                color: 'var(--bento-danger-text)',
                                cursor: 'pointer',
                                textDecoration: 'underline',
                              }}
                            >
                              Eliminar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </BentoCard>
      </section>

      {/* 3. Lista de Reservas del Día */}
      <section aria-label="Reservas del día">
        <BentoCard style={{ backgroundColor: 'var(--bento-card-bg)', padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: '1.125rem',
                  fontWeight: 600,
                  fontFamily: 'var(--bento-font-heading)',
                  color: 'var(--bento-text)',
                }}
              >
                Reservas del Día
              </h2>
              <span
                style={{
                  backgroundColor: 'var(--bento-status-reserved-bg)',
                  color: 'var(--bento-status-reserved-text)',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                }}
              >
                {activeReservationsToday.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleOpenReservation()}
              style={{
                padding: '6px 12px',
                backgroundColor: 'var(--bento-card-bg-solid)',
                color: 'var(--bento-text)',
                border: '1px solid var(--bento-border)',
                borderRadius: 'var(--bento-pill-radius)',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              + Nueva Reserva
            </button>
          </div>

          {activeReservationsToday.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
              No hay reservas programadas para el día de hoy.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {activeReservationsToday.map((res) => {
                const tableMatch = tables.find((t) => t.tableId === res.tableId);
                const tableLabel = tableMatch?.label ? `Mesa ${tableMatch.label}` : `Mesa ${res.tableId}`;

                let timeStr = 'Hoy';
                try {
                  const d = new Date(res.reservedFor);
                  timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                } catch {
                  timeStr = res.reservedFor;
                }

                return (
                  <div
                    key={res.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 16px',
                      backgroundColor: 'var(--bento-card-bg-solid)',
                      borderRadius: 'var(--bento-inner-radius)',
                      border: '1px solid var(--bento-border)',
                      flexWrap: 'wrap',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--bento-text)' }}>
                          {res.customerName}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--bento-text-muted)' }}>
                          • {res.phone}
                        </span>
                        <span
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            backgroundColor: 'var(--bento-subtle)',
                            color: 'var(--bento-primary)',
                            borderRadius: '4px',
                          }}
                        >
                          {tableLabel}
                        </span>
                      </div>
                      <p style={{ margin: '4px 0 0 0', fontSize: '0.75rem', color: 'var(--bento-text-muted)' }}>
                        {res.partySize} personas • {timeStr}
                        {res.notes ? ` • Nota: ${res.notes}` : ''}
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleClienteLlego(res.tableId, tableMatch?.label || res.tableId)}
                        style={{
                          padding: '6px 12px',
                          backgroundColor: 'var(--bento-card-bg-solid)',
                          color: 'var(--bento-text)',
                          border: '1px solid var(--bento-border)',
                          borderRadius: 'var(--bento-pill-radius)',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Cliente Llegó
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelarReserva(res.tableId)}
                        style={{
                          padding: '6px 12px',
                          backgroundColor: 'transparent',
                          color: 'var(--bento-danger-text)',
                          border: '1px solid var(--bento-status-occupied)',
                          borderRadius: 'var(--bento-pill-radius)',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </BentoCard>
      </section>

      {/* 4. Brief Operativo y Alertas (asistencia y llamadas) */}
      <section aria-label="Brief operativo y alertas">
        <BentoCard style={{ backgroundColor: 'var(--bento-card-bg)', padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <h2
              style={{
                margin: 0,
                fontSize: '18px',
                fontFamily: 'var(--bento-font-heading)',
                color: 'var(--bento-text)',
              }}
            >
              Brief Operativo & Alertas
            </h2>
            {serviceCalls.length > 0 && (
              <StatusChip tone="warning" label={`${serviceCalls.length} pendientes`} />
            )}
          </div>
          {serviceCalls.length === 0 ? (
            <EmptyState
              title="Sin alertas activas"
              description="Servicio al día. No hay llamadas de mesero ni solicitudes pendientes."
            />
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {serviceCalls.map((call) => {
                const tableMatch = tables.find((t) => (t.tableId || (t as any).id) === call.tableId);
                const tableLabel = tableMatch?.label ? `Mesa ${tableMatch.label}` : `Mesa ${call.tableId}`;

                return (
                  <li
                    key={call.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: 'var(--bento-inner-radius)',
                      background: 'var(--bento-card-bg-solid)',
                      border: '1px solid var(--bento-border)',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontWeight: 700, fontSize: '14px', color: 'var(--bento-text)' }}>
                        {tableLabel}
                      </span>
                      <span style={{ fontSize: '13px', color: 'var(--bento-text-muted)' }}>
                        {call.note || 'Solicitud de asistencia'}
                      </span>
                    </div>
                    <StatusChip tone="warning" label="Pendiente" />
                  </li>
                );
              })}
            </ul>
          )}
        </BentoCard>
      </section>

      {/* MODAL: Crear Mesa Individual (solo A/M) */}
      {canManage && showCreateTableModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-create-table-title"
          ref={createTableModalRef}
          tabIndex={-1}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'color-mix(in srgb, var(--bento-accent-strong) 45%, transparent)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateTableModal(false);
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--bento-card-bg-solid)',
              borderRadius: 'var(--bento-card-radius)',
              width: '100%',
              maxWidth: '420px',
              padding: '28px',
              boxShadow: 'var(--bento-card-shadow)',
              border: '1px solid var(--bento-border)',
            }}
          >
            <h3 id="modal-create-table-title" style={{ margin: '0 0 16px 0', fontSize: '1.25rem', fontWeight: 600, color: 'var(--bento-text-strong)' }}>
              Nueva Mesa
            </h3>

            {createTableError && (
              <div role="alert" style={{ color: 'var(--bento-status-occupied-text)', fontSize: '0.8125rem', marginBottom: '12px' }}>
                {createTableError}
              </div>
            )}

            <form onSubmit={handleSubmitCreateTable} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label htmlFor="create-table-label" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Nombre o Identificador de Mesa
                </label>
                <input
                  id="create-table-label"
                  type="text"
                  placeholder="Ej. 1, 10 o Terraza 2"
                  value={newTableLabel}
                  onChange={(e) => setNewTableLabel(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label htmlFor="create-table-capacity" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Capacidad (Puestos)
                </label>
                <input
                  id="create-table-capacity"
                  type="number"
                  min={1}
                  value={newTableCapacity}
                  onChange={(e) => setNewTableCapacity(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label htmlFor="create-table-zone" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Zona
                </label>
                <select
                  id="create-table-zone"
                  value={newTableZoneId}
                  onChange={(e) => setNewTableZoneId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                >
                  <option value="">(Sin zona asignada)</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateTableModal(false)}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bento-card-bg-solid)',
                    color: 'var(--bento-text-secondary)',
                    border: '1px solid var(--bento-border)',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingTable}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bento-primary)',
                    color: 'var(--bento-card-bg-solid)',
                    border: 'none',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: submittingTable ? 'wait' : 'pointer',
                  }}
                >
                  Guardar Mesa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Crear Mesas en Lote (solo A/M) */}
      {canManage && (
        <CreateTablesBatchModal
          open={showBatchCreateModal}
          existingTables={tableItems}
          zones={zones}
          defaultZoneId={zoneFilter !== 'TODAS' ? zoneFilter : zones[0]?.id}
          onClose={() => setShowBatchCreateModal(false)}
          onSuccess={async (created) => {
            showToast(`${created.length} mesa(s) creadas`);
            await loadAllData({ silent: true });
          }}
        />
      )}

      {/* MODAL: Editar Mesa Individual (solo A/M) */}
      {canManage && (
        <EditTableModal
          table={editingTable}
          zones={zones}
          onClose={() => setEditingTable(null)}
          onSuccess={async (updated) => {
            showToast(`Mesa ${updated.label} actualizada`);
            await loadAllData({ silent: true });
          }}
        />
      )}

      {/* MODAL: Editar / Renombrar Mesas en Lote (solo A/M) */}
      {canManage && (
        <BatchEditModal
          open={showBatchEditModal}
          tables={selectedTables}
          zones={zones}
          onClose={() => setShowBatchEditModal(false)}
          onSuccess={async (updated) => {
            showToast(`${updated.length} mesa(s) actualizadas`);
            clearSelection();
            await loadAllData({ silent: true });
          }}
        />
      )}

      {/* MODAL: Eliminar Mesas en Lote (solo A/M) */}
      {canManage && (
        <DeleteTablesDialog
          open={tablesToDelete.length > 0}
          tablesToDelete={tablesToDelete}
          occupiedTableIds={activeSessionTableIds}
          reservedTableIds={todayReservedTableIds}
          onClose={() => setTablesToDelete([])}
          onCompleted={async (res) => {
            await loadAllData({ silent: true });
            if (res.deleted.length > 0) {
              showToast(`${res.deleted.length} mesa(s) eliminadas`);
            }
            if (res.failed.length === 0) {
              clearSelection();
            }
          }}
        />
      )}

      {/* MODAL: Eliminar Mesa Individual (solo A/M) */}
      {canManage && deletingTable && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-table-title"
          ref={deleteTableModalRef}
          tabIndex={-1}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'color-mix(in srgb, var(--bento-accent-strong) 45%, transparent)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingTable(null);
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--bento-card-bg-solid)',
              borderRadius: 'var(--bento-card-radius)',
              width: '100%',
              maxWidth: '400px',
              padding: '28px',
              boxShadow: 'var(--bento-card-shadow)',
              border: '1px solid var(--bento-border)',
            }}
          >
            <h3 id="modal-delete-table-title" style={{ margin: '0 0 12px 0', fontSize: '1.25rem', fontWeight: 600, color: 'var(--bento-text-strong)' }}>
              {`¿Eliminar ${formatTableDisplayTitle(deletingTable.label)}?`}
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '0.875rem', color: 'var(--bento-text-secondary)' }}>
              Esta acción no se puede deshacer. Las mesas con sesión activa o reserva vigente no pueden eliminarse.
            </p>

            {deleteTableError && (
              <div role="alert" style={{ color: 'var(--bento-status-occupied-text)', fontSize: '0.8125rem', marginBottom: '12px' }}>
                {deleteTableError}
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setDeletingTable(null)}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bento-card-bg-solid)',
                  color: 'var(--bento-text-secondary)',
                  border: '1px solid var(--bento-border)',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTable}
                disabled={submittingDelete}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bento-status-occupied-strong)',
                  color: 'var(--bento-card-bg-solid)',
                  border: 'none',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: submittingDelete ? 'wait' : 'pointer',
                }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Ver / Rotar QR (Rotar QR solo para A/M) */}
      <QrModal
        activeTableQr={
          activeTableQr
            ? ({
                ...activeTableQr,
                createdAt: activeTableQr.createdAt || '',
              } as TableItem)
            : null
        }
        qrData={qrData}
        qrLoading={qrLoading}
        qrError={qrError}
        canMutate={canManage}
        onRotateQr={handleRotateQrCode}
        onClose={() => {
          setActiveTableQr(null);
          setQrData(null);
          setQrError(null);
        }}
      />

      {/* MODAL: Gestionar Zonas (solo A/M) */}
      {canManage && showZonesModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-zones-title"
          ref={zonesModalRef}
          tabIndex={-1}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'color-mix(in srgb, var(--bento-accent-strong) 45%, transparent)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowZonesModal(false);
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--bento-card-bg-solid)',
              borderRadius: 'var(--bento-card-radius)',
              width: '100%',
              maxWidth: '500px',
              padding: '28px',
              boxShadow: 'var(--bento-card-shadow)',
              border: '1px solid var(--bento-border)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 id="modal-zones-title" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600, color: 'var(--bento-text-strong)' }}>
                Gestión de Zonas
              </h3>
              <button
                type="button"
                onClick={() => setShowZonesModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: 'var(--bento-text-secondary)' }}
              >
                ✕
              </button>
            </div>

            {zoneActionError && (
              <div role="alert" style={{ color: 'var(--bento-status-occupied-text)', fontSize: '0.8125rem', marginBottom: '12px' }}>
                {zoneActionError}
              </div>
            )}

            {/* Crear nueva zona */}
            <form onSubmit={handleCreateZone} style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="Nombre de la zona (ej. Terraza)"
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  required
                  style={{
                    flex: 2,
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.8125rem',
                    outline: 'none',
                  }}
                />
                <input
                  type="number"
                  placeholder="Orden"
                  value={newZoneSortOrder}
                  onChange={(e) => setNewZoneSortOrder(Number(e.target.value))}
                  style={{
                    width: '60px',
                    padding: '8px 8px',
                    borderRadius: '10px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.8125rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  disabled={submittingZone}
                  style={{
                    padding: '8px 14px',
                    backgroundColor: 'var(--bento-primary)',
                    color: 'var(--bento-card-bg-solid)',
                    border: 'none',
                    borderRadius: '10px',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: submittingZone ? 'wait' : 'pointer',
                  }}
                >
                  Agregar
                </button>
              </div>

              {availableWaiters.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--bento-text-muted)' }}>
                    Asignar meseros:
                  </span>
                  {availableWaiters.map((w) => {
                    const isZoneSelected = newZoneStaffIds.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          if (isZoneSelected) {
                            setNewZoneStaffIds(newZoneStaffIds.filter((id) => id !== w.id));
                          } else {
                            setNewZoneStaffIds([...newZoneStaffIds, w.id]);
                          }
                        }}
                        style={{
                          fontSize: '0.6875rem',
                          padding: '2px 8px',
                          borderRadius: 'var(--bento-pill-radius)',
                          border: isZoneSelected ? '1px solid var(--bento-primary)' : '1px solid var(--bento-border)',
                          backgroundColor: isZoneSelected ? 'var(--bento-primary)' : 'var(--bento-card-bg-solid)',
                          color: isZoneSelected ? 'var(--bento-card-bg-solid)' : 'var(--bento-text)',
                          cursor: 'pointer',
                        }}
                      >
                        {isZoneSelected ? '✓ ' : '+ '}{w.displayName || w.email}
                      </button>
                    );
                  })}
                </div>
              )}
            </form>

            {/* Lista de zonas */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {zones.map((z) => {
                const isEditing = editingZoneId === z.id;
                const assignedCount = tables.filter((t) => t.zoneId === z.id).length;

                return (
                  <div
                    key={z.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '10px 14px',
                      backgroundColor: 'var(--bento-subtle)',
                      borderRadius: '12px',
                      border: '1px solid var(--bento-border)',
                    }}
                  >
                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            value={editZoneName}
                            onChange={(e) => setEditZoneName(e.target.value)}
                            style={{
                              flex: 1,
                              padding: '4px 8px',
                              borderRadius: '8px',
                              border: '1px solid var(--bento-primary)',
                              fontSize: '0.8125rem',
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateZone(z.id)}
                            style={{
                              padding: '4px 10px',
                              backgroundColor: 'var(--bento-primary)',
                              color: 'var(--bento-card-bg-solid)',
                              border: 'none',
                              borderRadius: '8px',
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingZoneId(null);
                              setEditZoneStaffIds([]);
                            }}
                            style={{
                              padding: '4px 8px',
                              backgroundColor: 'transparent',
                              color: 'var(--bento-text-secondary)',
                              border: 'none',
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            Cancelar
                          </button>
                        </div>

                        {availableWaiters.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--bento-text-muted)' }}>
                              Meseros asignados:
                            </span>
                            {availableWaiters.map((w) => {
                              const isZoneSelected = editZoneStaffIds.includes(w.id);
                              return (
                                <button
                                  key={w.id}
                                  type="button"
                                  onClick={() => {
                                    if (isZoneSelected) {
                                      setEditZoneStaffIds(editZoneStaffIds.filter((id) => id !== w.id));
                                    } else {
                                      setEditZoneStaffIds([...editZoneStaffIds, w.id]);
                                    }
                                  }}
                                  style={{
                                    fontSize: '0.6875rem',
                                    padding: '2px 8px',
                                    borderRadius: 'var(--bento-pill-radius)',
                                    border: isZoneSelected ? '1px solid var(--bento-primary)' : '1px solid var(--bento-border)',
                                    backgroundColor: isZoneSelected ? 'var(--bento-primary)' : 'var(--bento-card-bg-solid)',
                                    color: isZoneSelected ? 'var(--bento-card-bg-solid)' : 'var(--bento-text)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  {isZoneSelected ? '✓ ' : '+ '}{w.displayName || w.email}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div>
                          <div>
                            <span style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--bento-text-strong)' }}>
                              {z.name}
                            </span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--bento-text-muted)', marginLeft: '8px' }}>
                              ({assignedCount} mesas)
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                            {z.staffIds && z.staffIds.length > 0 ? (
                              z.staffIds.map((sid) => {
                                const w = availableWaiters.find((u) => u.id === sid);
                                return (
                                  <span
                                    key={sid}
                                    style={{
                                      fontSize: '0.6875rem',
                                      padding: '2px 6px',
                                      borderRadius: 'var(--bento-pill-radius)',
                                      backgroundColor: 'var(--bento-card-bg-solid)',
                                      color: 'var(--bento-text)',
                                      fontWeight: 500,
                                    }}
                                  >
                                    👤 {w?.displayName || w?.email || sid}
                                  </span>
                                );
                              })
                            ) : (
                              <span style={{ fontSize: '0.6875rem', color: 'var(--bento-text-muted)', fontStyle: 'italic' }}>
                                Sin meseros asignados
                              </span>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingZoneId(z.id);
                              setEditZoneName(z.name);
                              setEditZoneStaffIds(z.staffIds || []);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              fontSize: '0.75rem',
                              color: 'var(--bento-primary)',
                              cursor: 'pointer',
                            }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteZone(z.id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              fontSize: '0.75rem',
                              color: 'var(--bento-danger-text)',
                              cursor: 'pointer',
                            }}
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Nueva Reserva */}
      {showReservationModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-reservation-title"
          ref={reservationModalRef}
          tabIndex={-1}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'color-mix(in srgb, var(--bento-accent-strong) 45%, transparent)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowReservationModal(false);
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--bento-card-bg-solid)',
              borderRadius: 'var(--bento-card-radius)',
              width: '100%',
              maxWidth: '420px',
              padding: '28px',
              boxShadow: 'var(--bento-card-shadow)',
              border: '1px solid var(--bento-border)',
            }}
          >
            <h3 id="modal-reservation-title" style={{ margin: '0 0 16px 0', fontSize: '1.25rem', fontWeight: 600, color: 'var(--bento-text-strong)' }}>
              Nueva Reserva
            </h3>

            {reservationError && (
              <div role="alert" style={{ color: 'var(--bento-status-occupied-text)', fontSize: '0.8125rem', marginBottom: '12px' }}>
                {reservationError}
              </div>
            )}

            <form onSubmit={handleSubmitReservation} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label htmlFor="res-table-select" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Mesa
                </label>
                <select
                  id="res-table-select"
                  value={resTableId}
                  onChange={(e) => setResTableId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                >
                  {tables.map((t) => (
                    <option key={t.tableId} value={t.tableId}>
                      Mesa {t.label} ({t.capacity || 4} puestos)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="res-customer-name" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Nombre del Cliente
                </label>
                <input
                  id="res-customer-name"
                  type="text"
                  placeholder="Ej. Carolina Gómez"
                  value={resCustomerName}
                  onChange={(e) => setResCustomerName(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '12px' }}>
                <div style={{ flex: 1 }}>
                  <label htmlFor="res-phone" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                    Teléfono
                  </label>
                  <input
                    id="res-phone"
                    type="text"
                    placeholder="310 123 4567"
                    value={resPhone}
                    onChange={(e) => setResPhone(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      border: '1px solid var(--bento-border)',
                      backgroundColor: 'var(--bento-subtle)',
                      fontSize: '0.875rem',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  />
                </div>

                <div style={{ width: '90px' }}>
                  <label htmlFor="res-party-size" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                    Personas
                  </label>
                  <input
                    id="res-party-size"
                    type="number"
                    min={1}
                    value={resPartySize}
                    onChange={(e) => setResPartySize(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      border: '1px solid var(--bento-border)',
                      backgroundColor: 'var(--bento-subtle)',
                      fontSize: '0.875rem',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="res-time" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Hora de Llegada
                </label>
                <input
                  id="res-time"
                  type="time"
                  value={resTime}
                  onChange={(e) => setResTime(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label htmlFor="res-notes" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}>
                  Notas u Ocasión (Opcional)
                </label>
                <input
                  id="res-notes"
                  type="text"
                  placeholder="Ej. Aniversario, mesa tranquila"
                  value={resNotes}
                  onChange={(e) => setResNotes(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowReservationModal(false)}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bento-card-bg-solid)',
                    color: 'var(--bento-text-secondary)',
                    border: '1px solid var(--bento-border)',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingReservation}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bento-primary)',
                    color: 'var(--bento-card-bg-solid)',
                    border: 'none',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: submittingReservation ? 'wait' : 'pointer',
                  }}
                >
                  Confirmar Reserva
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cambiar Mesa (R12) */}
      {movingTableData && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'color-mix(in srgb, var(--bento-accent-strong) 45%, transparent)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMovingTableData(null);
          }}
        >
          <div
            ref={moveTableModalRef}
            tabIndex={-1}
            style={{
              backgroundColor: 'var(--bento-card-bg-solid)',
              borderRadius: 'var(--bento-card-radius)',
              padding: '24px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: 'var(--bento-card-shadow)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: 'var(--bento-text)' }}>
                Cambiar Mesa {movingTableData.sourceTableLabel}
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.8125rem', color: 'var(--bento-text-muted)' }}>
                Selecciona la mesa libre a la cual trasladar la comanda y comensales.
              </p>
            </div>

            {moveError && (
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: 'var(--bento-note-item-bg)',
                  color: 'var(--bento-status-occupied-text)',
                  borderRadius: '8px',
                  fontSize: '0.8125rem',
                }}
              >
                {moveError}
              </div>
            )}

            {availableMoveTables.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--bento-text-muted)', fontStyle: 'italic' }}>
                No hay otras mesas libres disponibles en este momento.
              </p>
            ) : (
              <div>
                <label
                  htmlFor="dashboard-target-table-select"
                  style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--bento-text-secondary)', marginBottom: '4px' }}
                >
                  Mesa de Destino
                </label>
                <select
                  id="dashboard-target-table-select"
                  value={targetMoveTableId}
                  onChange={(e) => setTargetMoveTableId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                >
                  <option value="">-- Seleccionar mesa libre --</option>
                  {availableMoveTables.map((t) => {
                    const zName = zones.find((z) => z.id === t.zoneId)?.name || 'Sin zona';
                    const displayLabel = formatTableDisplayTitle(t.label);
                    return (
                      <option key={t.tableId} value={t.tableId}>
                        {displayLabel} ({t.capacity || 4} puestos • {zName})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setMovingTableData(null)}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bento-card-bg-solid)',
                  color: 'var(--bento-text-secondary)',
                  border: '1px solid var(--bento-border)',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmMoveTable}
                disabled={!targetMoveTableId || submittingMove}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '12px',
                  backgroundColor: !targetMoveTableId || submittingMove ? 'var(--bento-subtle)' : 'var(--bento-primary)',
                  color: !targetMoveTableId || submittingMove ? 'var(--bento-text-muted)' : 'var(--bento-card-bg-solid)',
                  border: 'none',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: !targetMoveTableId || submittingMove ? 'not-allowed' : 'pointer',
                }}
              >
                {submittingMove ? 'Cambiando...' : 'Confirmar Traslado'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
