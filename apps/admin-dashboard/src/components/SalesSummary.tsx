'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BentoCard, Button, KpiValue, Skeleton } from '@packages/ui-components';
import { formatCOP } from '@packages/shared-types';
import { ApiClient } from '../lib/api';
import { getUserRole } from '../lib/auth';

interface SalesReport {
  total: string;
  tickets: number;
  averageTicket: string;
}

function canViewSales(): boolean {
  const tokenRole = getUserRole(ApiClient.token);
  if (tokenRole) return tokenRole === 'ADMIN' || tokenRole === 'MANAGER';
  try {
    const user = JSON.parse(localStorage.getItem('resto_user') || '{}');
    return user.role === 'ADMIN' || user.role === 'MANAGER';
  } catch {
    return false;
  }
}

export function SalesSummary() {
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<SalesReport | null>(null);
  const [error, setError] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError(false);
    try {
      const response = await ApiClient.request('/v1/reports/sales/today');
      if (current === requestId.current) {
        setReport(response?.data ?? response);
      }
    } catch {
      if (current === requestId.current) {
        setError(true);
      }
    } finally {
      if (current === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!canViewSales()) return undefined;
    setAllowed(true);
    void load();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      ++requestId.current;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [load]);

  if (!allowed) return null;
  if (loading) {
    return (
      <div role="status" aria-label="Cargando ventas" style={{ marginTop: '24px' }}>
        <Skeleton />
      </div>
    );
  }
  if (error || !report) {
    return (
      <div
        role="alert"
        style={{
          marginTop: '24px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          color: 'var(--bento-text)',
        }}
      >
        <span>No se pudieron cargar las ventas.</span>
        <Button variant="secondary" onClick={() => void load()}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '24px',
        marginTop: '24px',
      }}
    >
      <BentoCard
        style={{
          backgroundColor: 'var(--bento-card-bg-solid)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <KpiValue
          label="Ventas del Día"
          value={formatCOP(report.total)}
          tone="neutral"
        />
        {report.tickets === 0 && (
          <p
            style={{
              margin: 0,
              fontSize: '0.875rem',
              color: 'var(--bento-text-muted)',
            }}
          >
            Sin ventas hoy
          </p>
        )}
      </BentoCard>
      <BentoCard
        style={{
          backgroundColor: 'var(--bento-card-bg-solid)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <KpiValue
          label="Ticket Promedio"
          value={formatCOP(report.averageTicket)}
          tone="neutral"
        />
      </BentoCard>
    </div>
  );
}
