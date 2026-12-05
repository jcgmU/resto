"use client";
import React, { useState, useEffect, Suspense, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { FeatureGuard, BentoCard, Skeleton, getTableDisplayName } from '@packages/ui-components';
import { BillDTO, PaymentMethod, TableSessionDTO, TableDTO, PendingOrderSummaryDTO } from '@packages/shared-types';
import {
  ActiveTablesGrid,
  BillSummaryCard,
  PaymentMethodPicker,
  ConfirmPaymentButton,
  PaymentSuccessCard,
  ReleaseTableModal,
  dedupeSessions,
} from '../../../components/checkout';
import {
  fetchActiveSessions as apiFetchActiveSessions,
  fetchTables as apiFetchTables,
  fetchSessionBill,
  confirmCheckout,
  closeSession,
  retryInvoice,
  parseCheckoutError,
  FormattedCheckoutError,
} from '../../../lib/api/checkout';
import { ApiClient } from '../../../lib/api';
import { getUserRole, normalizeUserRole } from '../../../lib/auth';
import * as realtime from '../../../lib/realtime';

function CheckoutContent({ allowPendingOrdersOverride = true }: { allowPendingOrdersOverride?: boolean }) {
  const searchParams = useSearchParams();
  const tableIdParam = searchParams.get('tableId');
  const sessionParam = searchParams.get('session');
  const autoSelectedRef = useRef(false);

  const [sessions, setSessions] = useState<TableSessionDTO[]>([]);
  const [tables, setTables] = useState<TableDTO[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState<FormattedCheckoutError | null>(null);

  const [selectedSession, setSelectedSession] = useState<TableSessionDTO | null>(null);
  const [loadingBill, setLoadingBill] = useState(false);
  const [bill, setBill] = useState<BillDTO | null>(null);
  const [billError, setBillError] = useState<FormattedCheckoutError | null>(null);

  const [currentRequestGen, setCurrentRequestGen] = useState(0);
  const [loadedBillGen, setLoadedBillGen] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [paymentError, setPaymentError] = useState<string | undefined>(undefined);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [pendingOrders, setPendingOrders] = useState<PendingOrderSummaryDTO[]>([]);
  const [userRole, setUserRole] = useState<string>('');

  const [completedPayment, setCompletedPayment] = useState<{
    tableId: string;
    amount: number;
    method: PaymentMethod;
    sessionId?: string;
    invoiceStatus?: 'none' | 'pending' | 'issued' | 'error';
    invoiceRef?: string;
    invoiceError?: string;
  } | null>(null);

  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [releaseSuccess, setReleaseSuccess] = useState<{
    tableId: string;
    displayName: string;
  } | null>(null);

  const isMountedRef = useRef(true);
  const latestRequestedSessionIdRef = useRef<string | null>(null);
  const billRequestGenRef = useRef(0);
  const sessionsRequestGenRef = useRef(0);
  const isProcessingPaymentRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const paidSessionIdsRef = useRef<Set<string>>(new Set());

  const fetchTables = async () => {
    try {
      const data = await apiFetchTables();
      if (!isMountedRef.current) return;
      setTables(data.filter((t) => t && t.lifecycle !== 'deleted' && t.status !== 'deleted'));
    } catch {
      // no bloqueante si falla la lista de mesas
    }
  };

  const fetchActiveSessions = async () => {
    if (!isMountedRef.current) return;
    const requestGen = ++sessionsRequestGenRef.current;
    setLoadingSessions(true);
    setSessionError(null);
    try {
      const data = await apiFetchActiveSessions();
      if (!isMountedRef.current || requestGen !== sessionsRequestGenRef.current) return;
      setSessions(dedupeSessions(data.filter((s) => !paidSessionIdsRef.current.has(s.sessionId))));
    } catch (err: any) {
      if (!isMountedRef.current || requestGen !== sessionsRequestGenRef.current) return;
      setSessionError(parseCheckoutError(err));
    } finally {
      if (isMountedRef.current && requestGen === sessionsRequestGenRef.current) {
        setLoadingSessions(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;

    const jwtRole = getUserRole(ApiClient.token);
    if (jwtRole) {
      setUserRole(jwtRole);
    } else {
      try {
        const rawUser = typeof window !== 'undefined' ? window.localStorage?.getItem('resto_user') : null;
        if (rawUser) {
          const parsed = JSON.parse(rawUser);
          setUserRole(normalizeUserRole(parsed?.role) || '');
        }
      } catch {
        // ignore
      }
    }

    fetchActiveSessions();
    fetchTables();

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchActiveSessions();
        fetchTables();
      }
    };
    const handleFocus = () => {
      fetchActiveSessions();
      fetchTables();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
    }

    let socket: any = null;
    const handleSocketReload = () => {
      fetchActiveSessions();
      fetchTables();
    };
    const token = ApiClient.token;
    if (token) {
      try {
        socket = realtime.connectOrdersSocket(token);
        socket.on('connect', handleSocketReload);
        socket.on('table:status-changed', handleSocketReload);
        socket.on('session:checkout-completed', handleSocketReload);
      } catch {
        // Fallback gracefully
      }
    }

    return () => {
      isMountedRef.current = false;
      latestRequestedSessionIdRef.current = null;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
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
          socket.off?.('session:checkout-completed', handleSocketReload);
          socket.disconnect();
        } catch {}
      }
    };
  }, []);

  useEffect(() => {
    if ((!tableIdParam && !sessionParam) || autoSelectedRef.current || sessions.length === 0) return;
    const match = sessionParam
      ? sessions.find((s) => s.sessionId === sessionParam && s.status !== 'closed')
      : sessions.find((s) => s.tableId === tableIdParam && s.status !== 'closed');
    if (match && !paidSessionIdsRef.current.has(match.sessionId)) {
      autoSelectedRef.current = true;
      handleSelectSession(match);
    }
  }, [tableIdParam, sessionParam, sessions]);

  const handleSelectSession = async (session: TableSessionDTO) => {
    if (paidSessionIdsRef.current.has(session.sessionId)) {
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const requestedSessionId = session.sessionId;
    const reqGen = ++billRequestGenRef.current;
    latestRequestedSessionIdRef.current = requestedSessionId;

    setSelectedSession(session);
    setCurrentRequestGen(reqGen);
    setLoadedBillGen(null);
    setLoadingBill(true);
    setBill(null);
    setBillError(null);
    setPaymentError(undefined);
    setPendingOrders([]);
    setReleaseError(null);
    setCompletedPayment(null);
    setReleaseSuccess(null);
    setMethod(null);

    try {
      const billData = await fetchSessionBill(requestedSessionId, {
        signal: abortController.signal,
      });

      if (
        !isMountedRef.current ||
        paidSessionIdsRef.current.has(requestedSessionId) ||
        billRequestGenRef.current !== reqGen ||
        latestRequestedSessionIdRef.current !== requestedSessionId
      ) {
        return;
      }

      if (billData && billData.sessionId && billData.sessionId !== requestedSessionId) {
        return;
      }

      if ((billData?.payment as any)?.status === 'COMPLETED') {
        paidSessionIdsRef.current.add(requestedSessionId);
        latestRequestedSessionIdRef.current = null;
        setSessions((prev) => prev.filter((s) => s.sessionId !== requestedSessionId));
        setSelectedSession(null);
        setBill(null);
        setLoadedBillGen(null);
        setMethod(null);
        return;
      }

      setBill(billData);
      setLoadedBillGen(reqGen);
    } catch (err: any) {
      if (
        !isMountedRef.current ||
        paidSessionIdsRef.current.has(requestedSessionId) ||
        billRequestGenRef.current !== reqGen ||
        latestRequestedSessionIdRef.current !== requestedSessionId
      ) {
        return;
      }
      if (err?.name === 'AbortError' || abortController.signal.aborted) {
        return;
      }
      setBillError(parseCheckoutError(err));
    } finally {
      if (
        isMountedRef.current &&
        billRequestGenRef.current === reqGen &&
        latestRequestedSessionIdRef.current === requestedSessionId
      ) {
        setLoadingBill(false);
      }
    }
  };

  const activeBill =
    bill &&
    selectedSession &&
    bill.sessionId === selectedSession.sessionId &&
    loadedBillGen !== null &&
    loadedBillGen === currentRequestGen
      ? bill
      : null;

  const handleConfirmPayment = async (closePendingOrders?: boolean) => {
    if (isProcessingPaymentRef.current || isProcessingPayment) return;
    if (!selectedSession || !activeBill || !method) return;
    if (loadingBill) return;
    if (paidSessionIdsRef.current.has(selectedSession.sessionId)) return;
    if (activeBill.sessionId !== selectedSession.sessionId) return;
    if (
      loadedBillGen === null ||
      loadedBillGen !== currentRequestGen ||
      billRequestGenRef.current !== currentRequestGen
    ) {
      return;
    }

    // Snapshot immutable state at confirmation time
    const snapshotSessionId = selectedSession.sessionId;
    const snapshotTableId = selectedSession.tableId;
    const snapshotBillTotal = activeBill.total;
    const snapshotMethod = method;
    const snapshotRequestGen = billRequestGenRef.current;
    const snapshotClosePending = closePendingOrders === true;

    isProcessingPaymentRef.current = true;
    setIsProcessingPayment(true);
    if (!snapshotClosePending) {
      setPaymentError(undefined);
      setPendingOrders([]);
    }

    try {
      const result = await confirmCheckout({
        sessionId: snapshotSessionId,
        tableId: snapshotTableId,
        method: snapshotMethod,
        amount: snapshotBillTotal,
        ...(snapshotClosePending ? { closePendingOrders: true } : {}),
      });

      if (!isMountedRef.current) return;

      paidSessionIdsRef.current.add(snapshotSessionId);
      setSessions((prev) => prev.filter((s) => s.sessionId !== snapshotSessionId));

      const paymentData = result.payment;
      setCompletedPayment({
        tableId: snapshotTableId,
        amount: result.amount || snapshotBillTotal,
        method: snapshotMethod,
        sessionId: snapshotSessionId,
        invoiceStatus: paymentData?.invoiceStatus,
        invoiceRef: paymentData?.invoiceRef,
        invoiceError: paymentData?.invoiceError,
      });

      // Invalidate & clear selection if the currently selected session is the one that was just paid,
      // even if request generation advanced due to an A -> B -> A selection switch while POST was in flight.
      if (latestRequestedSessionIdRef.current === snapshotSessionId) {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
        const nextGen = ++billRequestGenRef.current;
        latestRequestedSessionIdRef.current = null;
        setCurrentRequestGen(nextGen);
        setSelectedSession(null);
        setBill(null);
        setLoadedBillGen(null);
        setLoadingBill(false);
        setMethod(null);
        setBillError(null);
        setPaymentError(undefined);
        setPendingOrders([]);
      }

      await fetchActiveSessions();
    } catch (err: any) {
      if (!isMountedRef.current) return;
      if (
        latestRequestedSessionIdRef.current === snapshotSessionId &&
        billRequestGenRef.current === snapshotRequestGen
      ) {
        const parsed = parseCheckoutError(err);
        setPaymentError(parsed.code || err.code || err.message || 'Error al procesar cobro');
        if (parsed.pendingOrders && Array.isArray(parsed.pendingOrders)) {
          setPendingOrders(parsed.pendingOrders);
        }
      }
    } finally {
      isProcessingPaymentRef.current = false;
      if (isMountedRef.current) {
        setIsProcessingPayment(false);
      }
    }
  };

  const handleReleaseTable = async () => {
    if (!selectedSession || isReleasing) return;
    const snapshotSessionId = selectedSession.sessionId;
    const snapshotTableId = selectedSession.tableId;
    setIsReleasing(true);
    setReleaseError(null);

    try {
      await closeSession(snapshotSessionId);
      if (!isMountedRef.current) return;

      paidSessionIdsRef.current.add(snapshotSessionId);
      setIsReleaseModalOpen(false);
      setReleaseSuccess({
        tableId: snapshotTableId,
        displayName: getTableDisplayName(snapshotTableId, tables),
      });
      setSessions((prev) => prev.filter((s) => s.sessionId !== snapshotSessionId));

      if (latestRequestedSessionIdRef.current === snapshotSessionId) {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
        const nextGen = ++billRequestGenRef.current;
        latestRequestedSessionIdRef.current = null;
        setCurrentRequestGen(nextGen);
        setSelectedSession(null);
        setBill(null);
        setLoadedBillGen(null);
        setMethod(null);
        setBillError(null);
        setPaymentError(undefined);
        setPendingOrders([]);
      }

      await fetchActiveSessions();
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const parsed = parseCheckoutError(err);
      setReleaseError(parsed.code || parsed.message);
    } finally {
      if (isMountedRef.current) {
        setIsReleasing(false);
      }
    }
  };

  const handleRetry = async () => {
    if (sessionError) {
      await fetchActiveSessions();
      return;
    }
    if (selectedSession && !activeBill) {
      await handleSelectSession(selectedSession);
      return;
    }
    if (paymentError) {
      await handleConfirmPayment(false);
      return;
    }
    if (releaseError) {
      await handleReleaseTable();
      return;
    }
  };

  const tableDisplayName = selectedSession
    ? getTableDisplayName(selectedSession.tableId, tables)
    : '';

  const pendingAmount =
    activeBill && !activeBill.payment && activeBill.total > 0 ? activeBill.total : 0;

  const canOverridePendingOrders =
    allowPendingOrdersOverride && (userRole === 'ADMIN' || userRole === 'MANAGER');

  return (
    <FeatureGuard flag="payments">
      <div data-testid="checkout-content" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {completedPayment && (
          <div style={{ marginBottom: '16px' }}>
            <PaymentSuccessCard
              tableId={completedPayment.tableId}
              amount={completedPayment.amount}
              method={completedPayment.method}
              tables={tables}
              sessionId={completedPayment.sessionId}
              invoiceStatus={completedPayment.invoiceStatus}
              invoiceRef={completedPayment.invoiceRef}
              invoiceError={completedPayment.invoiceError}
              onRetryInvoice={async () => {
                if (!completedPayment?.sessionId) return;
                try {
                  const retryRes = await retryInvoice(completedPayment.sessionId);
                  const pay = retryRes?.payment || retryRes;
                  if (pay && isMountedRef.current) {
                    setCompletedPayment((prev) =>
                      prev
                        ? {
                            ...prev,
                            invoiceStatus: pay.invoiceStatus,
                            invoiceRef: pay.invoiceRef,
                            invoiceError: pay.invoiceError,
                          }
                        : null
                    );
                  }
                } catch {}
              }}
            />
          </div>
        )}

        {releaseSuccess && (
          <div style={{ marginBottom: '16px' }}>
            <BentoCard
              data-testid="release-success-card"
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
                  Mesa liberada exitosamente.
                </span>
              </div>
              <div style={{ color: 'var(--bento-text-muted)', fontFamily: 'var(--bento-font-body)' }}>
                {releaseSuccess.displayName} • Sesión cerrada
              </div>
            </BentoCard>
          </div>
        )}

        <BentoCard
          style={{
            backgroundColor: 'var(--bento-card-bg-solid)',
            padding: '24px',
            marginBottom: '24px',
          }}
        >
          <h2
            style={{
              fontSize: '1.1rem',
              marginTop: 0,
              marginBottom: '16px',
              fontFamily: 'var(--bento-font-heading)',
              color: 'var(--bento-text)',
            }}
          >
            Mesas Activas
          </h2>

          {sessionError && (
            <div
              role="alert"
              data-testid="sessions-error-banner"
              tabIndex={-1}
              style={{
                padding: '12px 16px',
                borderRadius: 'var(--bento-inner-radius)',
                background: 'color-mix(in srgb, var(--bento-destructive) 10%, transparent)',
                color: 'var(--bento-destructive)',
                border: '1px solid var(--bento-destructive)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '16px',
              }}
            >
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
                <div>
                  <span style={{ fontWeight: 700, marginRight: '6px' }}>{sessionError.code}:</span>
                  <span style={{ fontFamily: 'var(--bento-font-body)' }}>{sessionError.userMessage}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={fetchActiveSessions}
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
                Reintentar
              </button>
            </div>
          )}

          <ActiveTablesGrid
            loading={loadingSessions}
            sessions={sessions}
            tables={tables}
            selectedSessionId={selectedSession?.sessionId}
            onSelectSession={handleSelectSession}
          />
        </BentoCard>

        {loadingBill && (
          <BentoCard data-testid="bill-skeleton" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Skeleton width="40%" height="28px" />
            <Skeleton width="100%" height="60px" />
          </BentoCard>
        )}

        {billError && !activeBill && (
          billError.code === 'BILL_NOT_FOUND' ? (
            <BentoCard
              data-testid="bill-empty-state"
              style={{
                padding: '24px',
                borderRadius: 'var(--bento-card-radius)',
                backgroundColor: 'var(--bento-card-bg-solid)',
                border: '1px solid var(--bento-border)',
                boxShadow: 'var(--bento-card-shadow)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
                flexWrap: 'wrap',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: 'var(--bento-inner-radius)',
                    backgroundColor: 'var(--bento-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--bento-text-muted)',
                    flexShrink: 0,
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                </div>
                <div>
                  <h3
                    style={{
                      margin: '0 0 4px 0',
                      fontSize: '1.1rem',
                      fontWeight: 600,
                      fontFamily: 'var(--bento-font-heading)',
                      color: 'var(--bento-text)',
                    }}
                  >
                    Mesa sin consumo
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.875rem',
                      color: 'var(--bento-text-muted)',
                      fontFamily: 'var(--bento-font-body)',
                    }}
                  >
                    Esta sesión no tiene pedidos registrados para cobrar.
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {selectedSession && (
                  <button
                    type="button"
                    onClick={() => setIsReleaseModalOpen(true)}
                    style={{
                      minHeight: '44px',
                      padding: '0 20px',
                      borderRadius: 'var(--bento-pill-radius)',
                      background: 'var(--bento-primary)',
                      color: 'var(--bento-card-bg-solid)',
                      border: 'none',
                      cursor: 'pointer',
                      fontFamily: 'var(--bento-font-body)',
                      fontWeight: 600,
                      boxShadow: 'var(--bento-card-shadow)',
                    }}
                  >
                    Liberar mesa
                  </button>
                )}
              </div>
            </BentoCard>
          ) : (
            <div
              role="alert"
              data-testid="bill-error-banner"
              tabIndex={-1}
              style={{
                padding: '16px',
                borderRadius: 'var(--bento-inner-radius)',
                background: 'color-mix(in srgb, var(--bento-destructive) 10%, transparent)',
                color: 'var(--bento-destructive)',
                border: '1px solid var(--bento-destructive)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '16px',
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
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <div>
                  <span style={{ fontWeight: 700, marginRight: '6px' }}>{billError.code}:</span>
                  <span style={{ fontFamily: 'var(--bento-font-body)' }}>{billError.userMessage}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleRetry}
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
                  Reintentar
                </button>
              </div>
            </div>
          )
        )}

        {activeBill && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <BillSummaryCard
              bill={activeBill}
              tables={tables}
              error={paymentError}
              onRetry={handleRetry}
              pendingOrders={pendingOrders}
              canOverridePendingOrders={canOverridePendingOrders}
              onOverridePendingOrders={() => handleConfirmPayment(true)}
              isSubmitting={isProcessingPayment}
            />
            <PaymentMethodPicker selectedMethod={method} onSelect={setMethod} />
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <ConfirmPaymentButton
                disabled={!method || loadingBill || isProcessingPayment}
                loading={isProcessingPayment}
                sessionId={selectedSession?.sessionId}
                total={activeBill.total}
                method={method}
                onConfirm={() => handleConfirmPayment(false)}
              />
              <button
                type="button"
                disabled={isProcessingPayment}
                onClick={() => setIsReleaseModalOpen(true)}
                style={{
                  minHeight: '44px',
                  padding: '0 20px',
                  borderRadius: 'var(--bento-pill-radius)',
                  background: 'transparent',
                  color: 'var(--bento-text)',
                  border: '1px solid var(--bento-border)',
                  fontFamily: 'var(--bento-font-body)',
                  fontWeight: 600,
                  cursor: isProcessingPayment ? 'not-allowed' : 'pointer',
                }}
              >
                Liberar mesa
              </button>
            </div>
          </div>
        )}

        {selectedSession && (
          <ReleaseTableModal
            open={isReleaseModalOpen}
            tableName={tableDisplayName}
            pendingAmount={pendingAmount}
            loading={isReleasing}
            error={releaseError}
            onConfirm={handleReleaseTable}
            onClose={() => setIsReleaseModalOpen(false)}
            onRetry={handleReleaseTable}
          />
        )}
      </div>
    </FeatureGuard>
  );
}

export default function CheckoutPage({
  allowPendingOrdersOverride = true,
}: {
  allowPendingOrdersOverride?: boolean;
} = {}) {
  return (
    <Suspense fallback={null}>
      <CheckoutContent allowPendingOrdersOverride={allowPendingOrdersOverride} />
    </Suspense>
  );
}
