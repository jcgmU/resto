import React, { useState } from 'react';
import { BillDTO, OrderDTO, OrderHistoryEventDTO, PaymentMethod, TableSessionDTO, TableDTO, PendingOrderSummaryDTO, formatCOP } from '@packages/shared-types';
import {
  BentoCard,
  KpiValue,
  ModalConfirm,
  Skeleton,
  ORDER_STATUS_LABELS,
  formatOrderNumber,
  getTableDisplayName,
  PAYMENT_METHOD_LABELS,
  shortId,
  OrderRoute,
} from '@packages/ui-components';
import { fetchOrderHistory } from '../../lib/api/kds';

export function dedupeSessions(sessions: TableSessionDTO[]): TableSessionDTO[] {
  const seen = new Set<string>();
  return sessions.filter((s) => {
    if (seen.has(s.sessionId)) return false;
    seen.add(s.sessionId);
    return true;
  });
}

export interface TableSessionGroup {
  tableId: string;
  sessions: TableSessionDTO[];
  primary: TableSessionDTO;
}

/** Una entrada por mesa; la sesión principal es la más reciente (el resto es legado). */
export function groupSessionsByTable(sessions: TableSessionDTO[]): TableSessionGroup[] {
  const groups = new Map<string, TableSessionDTO[]>();
  for (const session of dedupeSessions(sessions)) {
    groups.set(session.tableId, [...(groups.get(session.tableId) ?? []), session]);
  }
  return Array.from(groups, ([tableId, list]) => {
    const sorted = [...list].sort((x, y) => Date.parse(y.createdAt ?? '') - Date.parse(x.createdAt ?? '') || 0);
    return { tableId, sessions: sorted, primary: sorted[0] };
  });
}

export interface ActiveTablesGridProps {
  sessions: TableSessionDTO[];
  tables?: TableDTO[];
  onSelectSession?: (session: TableSessionDTO) => void;
  selectedSessionId?: string;
  loading?: boolean;
}

export function ActiveTablesGrid({
  sessions,
  tables,
  onSelectSession,
  selectedSessionId,
  loading = false,
}: ActiveTablesGridProps) {
  if (loading) {
    return (
      <div
        data-testid="checkout-skeleton"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 'var(--bento-grid-gap)',
        }}
      >
        {[1, 2, 3].map((i) => (
          <BentoCard
            key={i}
            style={{
              padding: '16px',
              minHeight: '80px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <Skeleton width="60%" height="24px" />
            <Skeleton width="40%" height="16px" />
          </BentoCard>
        ))}
      </div>
    );
  }

  if (!sessions || sessions.length === 0) {
    return (
      <div style={{ padding: '16px', color: 'var(--bento-text-muted)' }}>
        No hay mesas activas
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
        gap: 'var(--bento-grid-gap)',
      }}
    >
      {groupSessionsByTable(sessions).map((group) => {
        const session = group.primary;
        const isSelected = group.sessions.some((s) => s.sessionId === selectedSessionId);
        const displayName = getTableDisplayName(session.tableId, tables);
        return (
          <BentoCard
            key={group.tableId}
            data-selected={isSelected ? 'true' : undefined}
            interactive={Boolean(onSelectSession) && group.sessions.length === 1}
            onClick={group.sessions.length === 1 ? () => onSelectSession?.(session) : undefined}
            style={{
              padding: '16px',
              minHeight: '44px',
              border: isSelected
                ? '2px solid var(--bento-primary)'
                : '1px solid var(--bento-border)',
              backgroundColor: isSelected
                ? 'var(--bento-page-bg)'
                : 'var(--bento-card-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
              </svg>
              <span style={{ fontWeight: 600, fontSize: '1.1rem', fontFamily: 'var(--bento-font-heading)' }}>
                {displayName}
              </span>
            </div>
            <div
              style={{
                fontSize: '0.85rem',
                color: 'var(--bento-text-muted)',
                marginTop: '4px',
                fontFamily: 'var(--bento-font-body)',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              {group.sessions.length === 1 ? (
                <>
                  <span>
                    Abierta: {session.createdAt ? new Date(session.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                  </span>
                  <span>
                    Sesión #{shortId(session.sessionId)}
                  </span>
                </>
              ) : (
                <>
                  <span data-testid="grouped-sessions" style={{ color: 'var(--bento-status-reserved-text)', fontWeight: 600 }}>
                    {group.sessions.length} sesiones activas
                  </span>
                  {group.sessions.map((s) => (
                    <button
                      key={s.sessionId}
                      type="button"
                      aria-pressed={s.sessionId === selectedSessionId}
                      onClick={() => onSelectSession?.(s)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 8px',
                        minHeight: 'var(--bento-touch-target)',
                        borderRadius: 'var(--bento-inner-radius)',
                        border: s.sessionId === selectedSessionId ? '2px solid var(--bento-primary)' : '1px solid var(--bento-border)',
                        background: 'var(--bento-card-bg-solid)',
                        color: 'var(--bento-text)',
                        cursor: onSelectSession ? 'pointer' : 'default',
                        fontFamily: 'var(--bento-font-body)',
                        fontSize: '0.85rem',
                      }}
                    >
                      Sesión #{shortId(s.sessionId)} · {s.createdAt ? new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                    </button>
                  ))}
                </>
              )}
            </div>
          </BentoCard>
        );
      })}
    </div>
  );
}

export interface BillSummaryCardProps {
  bill: BillDTO;
  tables?: TableDTO[];
  error?: string;
  onRetry?: () => void;
  pendingOrders?: PendingOrderSummaryDTO[];
  canOverridePendingOrders?: boolean;
  onOverridePendingOrders?: () => void | Promise<void>;
  isSubmitting?: boolean;
  onFetchHistory?: (orderId: string) => Promise<OrderHistoryEventDTO[]>;
}

const PENDING_STATUS_LABELS: Record<string, string> = {
  PLACED: 'Por preparar',
  IN_KITCHEN: 'En preparación',
  READY: 'Listo para entregar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

function formatPendingOrderStatus(status?: string | null): string {
  if (!status) return '';
  return PENDING_STATUS_LABELS[status] || ORDER_STATUS_LABELS[status] || status;
}

function OrderRouteToggle({
  order,
  onFetchHistory,
}: {
  order: OrderDTO;
  onFetchHistory?: (orderId: string) => Promise<OrderHistoryEventDTO[]>;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<OrderHistoryEventDTO[] | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents((await (onFetchHistory ?? fetchOrderHistory)(order.id)) || []);
    } catch (err: any) {
      setError(err?.message || 'No se pudo cargar la ruta');
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (events === null) void load();
  };

  return (
    <div style={{ marginTop: '4px' }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        style={{
          background: 'none',
          border: 'none',
          padding: '2px 0',
          minHeight: '28px',
          color: 'var(--bento-primary)',
          fontSize: '0.8rem',
          fontWeight: 600,
          textDecoration: 'underline',
          cursor: 'pointer',
          fontFamily: 'var(--bento-font-body)',
        }}
      >
        {open ? 'Ocultar ruta' : 'Ver ruta'}
      </button>
      {open && (
        <div style={{ marginTop: '6px' }}>
          {loading ? (
            <span style={{ fontSize: '0.8rem', color: 'var(--bento-text-muted)' }}>Cargando ruta…</span>
          ) : error ? (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--bento-destructive)' }}>
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void load()}
                style={{ background: 'none', border: 'none', color: 'var(--bento-primary)', fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', minHeight: '28px' }}
              >
                Reintentar
              </button>
            </div>
          ) : (
            <OrderRoute status={order.status} events={events ?? []} createdAt={order.createdAt} mode="detail" />
          )}
        </div>
      )}
    </div>
  );
}

export function BillSummaryCard({
  bill,
  tables,
  error,
  onRetry,
  pendingOrders = [],
  canOverridePendingOrders = false,
  onOverridePendingOrders,
  isSubmitting = false,
  onFetchHistory,
}: BillSummaryCardProps) {
  const [isOverrideConfirmOpen, setIsOverrideConfirmOpen] = useState(false);
  const isOverrideSubmittingRef = React.useRef(false);

  React.useEffect(() => {
    setIsOverrideConfirmOpen(false);
  }, [bill.sessionId]);

  const activeOrders = (bill.orders || []).filter((o) => o.status !== 'CANCELLED');
  const isOrdersNotDelivered = error === 'ORDERS_NOT_DELIVERED' || pendingOrders.length > 0;

  const handleOverrideApprove = async () => {
    if (isOverrideSubmittingRef.current || isSubmitting) return;
    isOverrideSubmittingRef.current = true;
    setIsOverrideConfirmOpen(false);
    try {
      await onOverridePendingOrders?.();
    } finally {
      isOverrideSubmittingRef.current = false;
    }
  };

  return (
    <>
      <BentoCard
        style={{
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3
          style={{
            margin: 0,
            fontSize: '1.2rem',
            fontFamily: 'var(--bento-font-heading)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          Cuenta — {getTableDisplayName(bill.tableId, tables)}
        </h3>
        <KpiValue label="Total a cobrar" value={formatCOP(bill.total)} tone="accent" />
      </div>

      {error && (
        <div
          role="alert"
          data-testid={isOrdersNotDelivered ? 'pending-orders-alert' : 'payment-error-alert'}
          tabIndex={-1}
          style={
            isOrdersNotDelivered
              ? {
                  padding: '12px',
                  borderRadius: 'var(--bento-inner-radius)',
                  backgroundColor: 'var(--bento-card-bg-solid)',
                  color: 'var(--bento-status-occupied-text)',
                  border: '1px solid var(--bento-status-occupied-text)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }
              : {
                  padding: '12px',
                  borderRadius: 'var(--bento-inner-radius)',
                  background: 'color-mix(in srgb, var(--bento-destructive) 10%, transparent)',
                  color: 'var(--bento-destructive)',
                  border: '1px solid var(--bento-destructive)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }
          }
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span
                style={{
                  fontFamily: 'var(--bento-font-body)',
                  fontWeight: 600,
                  color: isOrdersNotDelivered ? 'var(--bento-status-occupied-text)' : undefined,
                }}
              >
                {error === 'SESSION_CLOSE_FAILED'
                  ? 'Error al cerrar la sesión en el servidor'
                  : error === 'BILL_EMPTY'
                  ? 'La mesa no tiene pedidos registrados para cobrar'
                  : error === 'SESSION_NOT_FOUND'
                  ? 'La sesión no existe o ya fue cerrada'
                  : error === 'BILL_NOT_FOUND'
                  ? 'No se encontró cuenta para esta sesión'
                  : error === 'ORDERS_NOT_DELIVERED'
                  ? 'Hay pedidos pendientes de entregar en cocina o bar.'
                  : error}
              </span>
            </div>
            {onRetry && !isOrdersNotDelivered && (
              <button
                type="button"
                onClick={onRetry}
                style={{
                  minHeight: '44px',
                  minWidth: '44px',
                  padding: '0 16px',
                  borderRadius: 'var(--bento-pill-radius)',
                  background: 'var(--bento-destructive)',
                  color: 'var(--bento-card-bg-solid)',
                  border: 'none',
                  cursor: 'pointer',
                  fontFamily: 'var(--bento-font-body)',
                  fontWeight: 600,
                }}
              >
                {error === 'SESSION_CLOSE_FAILED' ? 'Reintentar cierre' : 'Reintentar'}
              </button>
            )}
          </div>

          {isOrdersNotDelivered && pendingOrders.length > 0 && (
            <ul
              style={{
                margin: 0,
                paddingLeft: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                fontFamily: 'var(--bento-font-body)',
                fontSize: '0.875rem',
                color: 'var(--bento-status-occupied-text)',
              }}
            >
              {pendingOrders.map((po) => {
                const subStatuses: string[] = [];
                if (po.kitchenStatus) {
                  subStatuses.push(`Cocina: ${formatPendingOrderStatus(po.kitchenStatus)}`);
                }
                if (po.barStatus) {
                  subStatuses.push(`Bar: ${formatPendingOrderStatus(po.barStatus)}`);
                }
                return (
                  <li key={po.orderId}>
                    <strong>{formatOrderNumber(po.orderId)}</strong> — {formatPendingOrderStatus(po.status)}
                    {subStatuses.length > 0 ? ` (${subStatuses.join(' • ')})` : ''}
                  </li>
                );
              })}
            </ul>
          )}

          {isOrdersNotDelivered && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginTop: '4px' }}>
              {canOverridePendingOrders && onOverridePendingOrders ? (
                <button
                  type="button"
                  data-testid="override-pending-orders-btn"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting ? 'true' : undefined}
                  onClick={() => {
                    if (!isSubmitting) setIsOverrideConfirmOpen(true);
                  }}
                  style={{
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: 'var(--bento-pill-radius)',
                    backgroundColor: 'var(--bento-card-bg-solid)',
                    color: 'var(--bento-status-occupied-text)',
                    border: '1px solid var(--bento-status-occupied-text)',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    fontFamily: 'var(--bento-font-body)',
                    fontWeight: 600,
                  }}
                >
                  Cobrar igual y cerrar pedidos
                </button>
              ) : (
                <span
                  style={{
                    fontFamily: 'var(--bento-font-body)',
                    fontSize: '0.875rem',
                    fontWeight: 500,
                    color: 'var(--bento-status-occupied-text)',
                  }}
                >
                  Avisa a un administrador o encargado para cerrar estos pedidos
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {activeOrders.map((order) => (
          <div
            key={order.id}
            style={{
              padding: '8px 12px',
              borderBottom: '1px solid var(--bento-border)',
            }}
          >
            <div style={{ fontSize: '0.85rem', color: 'var(--bento-text-muted)', marginBottom: '4px', fontFamily: 'var(--bento-font-body)' }}>
              {formatOrderNumber(order.id)} • Subtotal: {formatCOP(order.total)}
            </div>
            <OrderRouteToggle order={order} onFetchHistory={onFetchHistory} />
            {order.items.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '2px 0',
                  fontFamily: 'var(--bento-font-body)',
                }}
              >
                <div>
                  <span style={{ marginRight: '6px' }}>{item.quantity}x</span>
                  <span>{item.productName}</span>
                </div>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCOP(item.unitPrice * item.quantity)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </BentoCard>
      {isOrdersNotDelivered && canOverridePendingOrders && onOverridePendingOrders && (
        <ModalConfirm
          open={isOverrideConfirmOpen && !isSubmitting}
          title="Cobrar igual y cerrar pedidos"
          current={{ label: 'Pedidos pendientes', value: String(pendingOrders.length) }}
          proposed={{ label: 'Total a cobrar', value: formatCOP(bill.total) }}
          impacts={[
            {
              label: 'Impacto',
              value:
                pendingOrders.length === 1
                  ? 'La orden pendiente se cancelará y se cobrará igual'
                  : `Las ${pendingOrders.length} órdenes pendientes se cancelarán y se cobrarán igual`,
            },
          ]}
          approveLabel="Confirmar cobro"
          rejectLabel="Cancelar"
          onApprove={handleOverrideApprove}
          onReject={() => setIsOverrideConfirmOpen(false)}
          onClose={() => setIsOverrideConfirmOpen(false)}
        />
      )}
    </>
  );
}

export interface PaymentMethodPickerProps {
  selectedMethod: PaymentMethod | null;
  onSelect: (method: PaymentMethod) => void;
}

export function PaymentMethodPicker({
  selectedMethod,
  onSelect,
}: PaymentMethodPickerProps) {
  const options: { method: PaymentMethod; label: string }[] = [
    { method: 'CASH', label: PAYMENT_METHOD_LABELS.CASH || 'Efectivo' },
    { method: 'CARD', label: PAYMENT_METHOD_LABELS.CARD || 'Tarjeta' },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Método de pago"
      style={{
        display: 'flex',
        gap: '12px',
        flexWrap: 'wrap',
      }}
    >
      {options.map((opt) => {
        const isSelected = selectedMethod === opt.method;
        return (
          <button
            key={opt.method}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelect(opt.method)}
            style={{
              minHeight: '44px',
              minWidth: '100px',
              padding: '0 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              borderRadius: 'var(--bento-pill-radius)',
              border: isSelected
                ? '2px solid var(--bento-primary)'
                : '1px solid var(--bento-border)',
              background: isSelected
                ? 'var(--bento-page-bg)'
                : 'var(--bento-card-bg-solid)',
              color: 'var(--bento-text)',
              cursor: 'pointer',
              fontFamily: 'var(--bento-font-body)',
              fontWeight: isSelected ? 600 : 400,
            }}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <line x1="2" y1="10" x2="22" y2="10" />
            </svg>
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface ConfirmPaymentButtonProps {
  disabled?: boolean;
  total?: number;
  method?: PaymentMethod | null;
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
  sessionId?: string;
}

export function ConfirmPaymentButton({
  disabled = false,
  total = 0,
  method = null,
  onConfirm,
  loading = false,
  sessionId,
}: ConfirmPaymentButtonProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = React.useRef(false);
  const isMountedRef = React.useRef(true);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    setIsConfirming(false);
  }, [sessionId]);

  const isPending = loading || isSubmitting;
  const isButtonDisabled = disabled || isPending;

  const handleApprove = async () => {
    if (isSubmittingRef.current || isPending) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setIsConfirming(false);
    try {
      await onConfirm();
    } finally {
      isSubmittingRef.current = false;
      if (isMountedRef.current) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={isButtonDisabled}
        aria-busy={isPending ? 'true' : undefined}
        data-pending={isPending ? 'true' : undefined}
        onClick={() => {
          if (!isButtonDisabled) setIsConfirming(true);
        }}
        style={{
          minHeight: '44px',
          minWidth: '44px',
          padding: '0 20px',
          borderRadius: 'var(--bento-pill-radius)',
          background: isButtonDisabled
            ? 'var(--bento-border)'
            : 'var(--bento-primary)',
          color: isButtonDisabled
            ? 'var(--bento-text-muted)'
            : 'var(--bento-card-bg-solid)',
          border: 'none',
          fontFamily: 'var(--bento-font-body)',
          fontWeight: 600,
          cursor: isButtonDisabled ? 'not-allowed' : 'pointer',
        }}
      >
        {isPending ? 'Procesando...' : 'Registrar cobro'}
      </button>

      <ModalConfirm
        open={isConfirming && !isPending}
        title="Confirmar cobro"
        current={{ label: 'Cuenta actual', value: formatCOP(total) }}
        proposed={{ label: 'Total a cobrar', value: formatCOP(total) }}
        impacts={[
          { label: 'Método', value: PAYMENT_METHOD_LABELS[method || 'CASH'] || 'Efectivo' },
        ]}
        approveLabel="Confirmar cobro"
        rejectLabel="Cancelar"
        onApprove={handleApprove}
        onReject={() => setIsConfirming(false)}
        onClose={() => setIsConfirming(false)}
      />
    </>
  );
}

export interface PaymentSuccessCardProps {
  tableId: string;
  amount: number;
  method: PaymentMethod;
  tables?: TableDTO[];
  sessionId?: string;
  invoiceStatus?: 'none' | 'pending' | 'issued' | 'error';
  invoiceRef?: string;
  invoiceError?: string;
  onRetryInvoice?: () => void;
}

export function PaymentSuccessCard({
  tableId,
  amount,
  method,
  tables,
  invoiceStatus,
  invoiceRef,
  invoiceError,
  onRetryInvoice,
}: PaymentSuccessCardProps) {
  return (
    <BentoCard
      data-testid="payment-success-card"
      style={{
        padding: '20px',
        border: '1px solid var(--bento-success)',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--bento-success)' }}>
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
        <span style={{ fontWeight: 700, fontSize: '1.2rem', fontFamily: 'var(--bento-font-heading)' }}>
          Cobro registrado. Mesa liberada.
        </span>
      </div>
      <div style={{ color: 'var(--bento-text-muted)', fontFamily: 'var(--bento-font-body)' }}>
        {getTableDisplayName(tableId, tables)} • Total: {formatCOP(amount)} • Medio: {PAYMENT_METHOD_LABELS[method] || method}
      </div>
      {invoiceStatus && invoiceStatus !== 'none' && (
        <div
          data-testid="invoice-status-section"
          style={{
            marginTop: '8px',
            paddingTop: '8px',
            borderTop: '1px solid var(--bento-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--bento-text)' }}>
              Factura electrónica:
            </span>
            <span
              data-testid="invoice-status-badge"
              style={{
                padding: '2px 8px',
                borderRadius: 'var(--bento-pill-radius)',
                fontSize: '0.75rem',
                fontWeight: 600,
                backgroundColor:
                  invoiceStatus === 'issued'
                    ? 'var(--bento-status-available)'
                    : invoiceStatus === 'pending'
                    ? 'var(--bento-note-general-bg)'
                    : 'var(--bento-note-item-bg)',
                color:
                  invoiceStatus === 'issued'
                    ? 'var(--bento-status-available-text)'
                    : invoiceStatus === 'pending'
                    ? 'var(--bento-status-reserved-text)'
                    : 'var(--bento-status-occupied-text)',
                border: '1px solid var(--bento-border)',
              }}
            >
              {invoiceStatus === 'issued'
                ? `Emitida ${invoiceRef ? `(Ref: ${invoiceRef})` : ''}`
                : invoiceStatus === 'pending'
                ? 'Pendiente de emisión'
                : `Error ${invoiceError ? `(${invoiceError})` : ''}`}
            </span>
          </div>
          {(invoiceStatus === 'pending' || invoiceStatus === 'error') && onRetryInvoice && (
            <button
              type="button"
              data-testid="retry-invoice-btn"
              onClick={onRetryInvoice}
              style={{
                padding: '4px 12px',
                borderRadius: 'var(--bento-pill-radius)',
                border: '1px solid var(--bento-border)',
                backgroundColor: 'var(--bento-card-bg-solid)',
                color: 'var(--bento-text)',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reintentar factura
            </button>
          )}
        </div>
      )}
    </BentoCard>
  );
}

export interface ReleaseTableModalProps {
  open: boolean;
  tableName: string;
  pendingAmount: number;
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
  onRetry?: () => void;
}

export function ReleaseTableModal({
  open,
  tableName,
  pendingAmount,
  loading = false,
  error = null,
  onConfirm,
  onClose,
  onRetry,
}: ReleaseTableModalProps) {
  if (!open) return null;

  const hasPending = pendingAmount > 0;

  return (
    <div
      data-testid="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        background: 'color-mix(in srgb, var(--bento-page-bg) 70%, transparent)',
        zIndex: 1000,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-table-dialog-title"
        data-component="modal-confirm"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !loading) {
            e.stopPropagation();
            onClose();
          }
        }}
        style={{
          width: '100%',
          maxWidth: '480px',
          background: 'var(--bento-card-bg-solid)',
          color: 'var(--bento-text)',
          borderRadius: 'var(--bento-card-radius)',
          border: '1px solid var(--bento-border)',
          boxShadow: 'var(--bento-card-shadow)',
          padding: '24px',
          fontFamily: 'var(--bento-font-body)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <h2
          id="release-table-dialog-title"
          style={{ margin: 0, fontSize: '20px', fontFamily: 'var(--bento-font-heading)' }}
        >
          Liberar mesa
        </h2>

        {hasPending ? (
          <div
            role="alert"
            tabIndex={-1}
            style={{
              padding: '14px',
              borderRadius: 'var(--bento-inner-radius)',
              background: 'color-mix(in srgb, var(--bento-destructive) 10%, transparent)',
              color: 'var(--bento-destructive)',
              border: '1px solid var(--bento-destructive)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>Acción bloqueada</span>
            </div>
            <span style={{ fontSize: '0.9rem' }}>
              La mesa tiene un consumo pendiente de {formatCOP(pendingAmount)} sin cobrar. No es posible liberar la mesa hasta liquidar la cuenta.
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <p style={{ margin: 0, color: 'var(--bento-text)' }}>
              La mesa <strong>{tableName}</strong> está al día y no tiene consumos pendientes.
            </p>
            <p style={{ margin: 0, color: 'var(--bento-text-muted)', fontSize: '0.9rem' }}>
              ¿Confirmas que deseas cerrar la sesión y liberar la mesa?
            </p>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid var(--bento-border)', paddingTop: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
            <span style={{ color: 'var(--bento-text-muted)' }}>Mesa</span>
            <span style={{ fontWeight: 600 }}>{tableName}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
            <span style={{ color: 'var(--bento-text-muted)' }}>Saldo pendiente</span>
            <span style={{ fontWeight: 700, color: hasPending ? 'var(--bento-destructive)' : 'var(--bento-success)' }}>
              {formatCOP(pendingAmount)}
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            tabIndex={-1}
            style={{
              padding: '12px',
              borderRadius: 'var(--bento-inner-radius)',
              background: 'color-mix(in srgb, var(--bento-destructive) 10%, transparent)',
              color: 'var(--bento-destructive)',
              border: '1px solid var(--bento-destructive)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <span>{error === 'SESSION_CLOSE_FAILED' ? 'Error al cerrar la sesión en el servidor' : error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                style={{
                  minHeight: '36px',
                  padding: '0 12px',
                  borderRadius: 'var(--bento-pill-radius)',
                  background: 'var(--bento-destructive)',
                  color: 'var(--bento-card-bg-solid)',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Reintentar cierre
              </button>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: '8px' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              minHeight: '44px',
              padding: '0 20px',
              borderRadius: 'var(--bento-pill-radius)',
              fontFamily: 'var(--bento-font-body)',
              fontSize: '14px',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              background: 'transparent',
              color: 'var(--bento-destructive)',
              border: '1px solid transparent',
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={hasPending || loading}
            onClick={hasPending ? undefined : onConfirm}
            title={hasPending ? 'Acción bloqueada: saldo pendiente sin cobrar' : 'Confirmar liberación'}
            style={{
              minHeight: '44px',
              padding: '0 20px',
              borderRadius: 'var(--bento-pill-radius)',
              fontFamily: 'var(--bento-font-body)',
              fontSize: '14px',
              fontWeight: 600,
              cursor: (hasPending || loading) ? 'not-allowed' : 'pointer',
              background: hasPending ? 'var(--bento-border)' : 'var(--bento-primary)',
              color: hasPending ? 'var(--bento-text-muted)' : 'var(--bento-card-bg-solid)',
              border: 'none',
              opacity: hasPending ? 0.6 : 1,
            }}
          >
            {loading ? 'Liberando...' : 'Confirmar liberación'}
          </button>
        </div>
      </div>
    </div>
  );
}

