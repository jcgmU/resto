"use client";
import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { ApiClient } from '../../lib/api';
import {
  getHomeRouteForRole,
  getUserRole,
  isRouteAllowedForRole,
  logout,
} from '../../lib/auth';
import { ChangePasswordModal } from '../../components/ChangePasswordModal';

interface TerminalUser {
  displayName?: string;
  monitorKind?: 'kitchen' | 'bar';
}

function getTerminalTitle(pathname: string, user: TerminalUser | null): string {
  if (pathname.includes('/monitor')) {
    return user?.monitorKind === 'bar' ? 'Monitor de Bar' : 'Monitor de Cocina';
  }
  if (pathname.includes('/terminal-mesero')) {
    return 'Terminal de Mesero';
  }
  if (pathname.includes('/terminal-caja')) {
    return 'Terminal de Caja';
  }
  return 'Terminal';
}

function getRoleLabel(role?: string, monitorKind?: string): string {
  const r = (role || '').toUpperCase();
  if (r === 'WAITER') return 'Mesero';
  if (r === 'CASHIER') return 'Cajero';
  if (r === 'MONITOR') return monitorKind === 'bar' ? 'Bar' : 'Cocina';
  if (r === 'ADMIN') return 'Administrador';
  if (r === 'MANAGER') return 'Gerente';
  if (r === 'STAFF') return 'Personal';
  return role || 'Personal';
}

export default function TerminalShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [currentUser, setCurrentUser] = useState<TerminalUser | null>(null);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  useEffect(() => {
    const token = ApiClient.token;
    if (!token) {
      setIsAuthenticated(false);
      if (typeof window !== 'undefined' && window.location) {
        window.history.pushState({}, '', '/login');
      }
      router.replace('/login');
      return;
    }

    const role = getUserRole(token);
    if (!isRouteAllowedForRole(pathname || '', role)) {
      setIsAuthenticated(false);
      const target = getHomeRouteForRole(role);
      if (target === '/login' && typeof window !== 'undefined' && window.location) {
        window.history.pushState({}, '', '/login');
      }
      router.replace(target);
      return;
    }

    try {
      const rawUser = typeof window !== 'undefined' ? localStorage.getItem('resto_user') : null;
      if (rawUser) {
        const u = JSON.parse(rawUser);
        setCurrentUser({
          displayName: u?.displayName,
          monitorKind: u?.monitorKind,
        });
      } else {
        setCurrentUser(null);
      }
    } catch {
      setCurrentUser(null);
    }

    setIsAuthenticated(true);
  }, [router, pathname]);

  const token = ApiClient.token;
  const role = getUserRole(token);
  const isAllowed = Boolean(token && isRouteAllowedForRole(pathname || '', role));

  if (!isAuthenticated || !isAllowed) {
    return null;
  }

  const title = getTerminalTitle(pathname || '', currentUser);
  const roleLabel = getRoleLabel(role ?? undefined, currentUser?.monitorKind);
  const canGoToPanel = role === 'ADMIN' || role === 'MANAGER';

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        width: '100%',
        maxWidth: '100%',
        backgroundColor: 'var(--bento-page-bg)',
        color: 'var(--bento-text)',
        fontFamily: 'var(--bento-font-body)',
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .terminal-header {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 0.5rem;
          padding: 0.5rem clamp(0.75rem, 3vw, 1.5rem);
          width: 100%;
          max-width: 100%;
          box-sizing: border-box;
          background-color: rgba(255, 255, 255, 0.65);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          border-bottom: 1px solid var(--bento-border);
          box-shadow: var(--bento-card-shadow);
          position: sticky;
          top: 0;
          z-index: 100;
        }
        .terminal-header-brand {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          min-width: 0;
          max-width: 100%;
          flex: 1 1 auto;
        }
        .terminal-header-title {
          margin: 0;
          font-size: 1.125rem;
          font-weight: 700;
          font-family: var(--bento-font-heading);
          color: var(--bento-text-strong);
          line-height: 1.2;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .terminal-header-actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.5rem;
          min-width: 0;
          max-width: 100%;
        }
        .terminal-user-info {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          min-width: 0;
          max-width: 100%;
        }
        .terminal-user-name {
          font-size: 0.875rem;
          font-weight: 600;
          color: var(--bento-text-strong);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          min-width: 0;
          max-width: 100%;
        }
        .terminal-role-pill {
          font-size: 0.75rem;
          font-weight: 600;
          padding: 0.2rem 0.5rem;
          border-radius: var(--bento-pill-radius);
          background-color: rgba(0, 0, 0, 0.06);
          color: var(--bento-text-muted);
          flex-shrink: 0;
        }
        .terminal-auth-actions {
          display: inline-flex;
          flex-wrap: nowrap;
          align-items: center;
          gap: 0.5rem;
          max-width: 100%;
        }
        .terminal-panel-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: var(--bento-touch-target);
          max-width: 100%;
          box-sizing: border-box;
          background: rgba(255, 255, 255, 0.7);
          border: 1px solid var(--bento-border);
          border-radius: var(--bento-inner-radius);
          padding: 0.375rem 0.75rem;
          font-size: 0.8125rem;
          font-weight: 600;
          color: var(--bento-text);
          cursor: pointer;
        }
        .terminal-auth-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: var(--bento-touch-target);
          max-width: 100%;
          box-sizing: border-box;
          border-radius: var(--bento-inner-radius);
          padding: 0.375rem 0.75rem;
          font-size: 0.8125rem;
          font-weight: 600;
          cursor: pointer;
        }
        @media (max-width: 767px) {
          .terminal-header {
            padding: 0.5rem 0.75rem;
            gap: 0.5rem;
          }
          .terminal-header-brand {
            order: 1;
            flex: 0 0 auto;
            gap: 0.5rem;
          }
          .terminal-header-title {
            font-size: 1rem;
            overflow: visible;
            text-overflow: clip;
          }
          .terminal-header-actions {
            display: contents;
          }
          .terminal-user-info {
            order: 2;
            flex: 1 1 0;
            min-width: 0;
            justify-content: flex-end;
          }
          .terminal-role-pill {
            display: none;
          }
          .terminal-auth-actions {
            order: 3;
            flex: 1 0 100%;
            display: flex;
            flex-wrap: nowrap;
            align-items: center;
            gap: 0.5rem;
          }
          .terminal-auth-btn {
            white-space: nowrap;
          }
          .terminal-panel-btn {
            order: 4;
          }
        }
      `}</style>

      {/* Barra superior de terminal */}
      <header className="terminal-header">
        <div className="terminal-header-brand">
          <div
            style={{
              width: '2rem',
              height: '2rem',
              flexShrink: 0,
              borderRadius: 'var(--bento-pill-radius)',
              backgroundColor: 'var(--bento-primary)',
              color: 'var(--bento-card-bg-solid)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '0.875rem',
            }}
          >
            R
          </div>
          <div style={{ minWidth: 0, maxWidth: '100%' }}>
            <h1
              data-testid="terminal-header-title"
              className="terminal-header-title"
            >
              {title}
            </h1>
          </div>
        </div>

        <div
          className="terminal-header-actions"
          data-testid="terminal-header-actions"
        >
          {canGoToPanel && (
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="terminal-panel-btn"
            >
              ← Ir al Panel
            </button>
          )}

          <div className="terminal-user-info">
            <span className="terminal-user-name">
              {currentUser?.displayName || 'Usuario'}
            </span>
            <span className="terminal-role-pill">
              {roleLabel}
            </span>
          </div>

          <div
            className="terminal-auth-actions"
            data-testid="terminal-auth-actions"
          >
            <button
              type="button"
              onClick={() => setChangePasswordOpen(true)}
              data-testid="terminal-change-password-btn"
              className="terminal-auth-btn"
              style={{
                backgroundColor: 'var(--bento-card-bg-solid)',
                border: '1px solid var(--bento-border)',
                color: 'var(--bento-text)',
                fontFamily: 'var(--bento-font-body)',
              }}
            >
              Cambiar contraseña
            </button>

            <button
              type="button"
              onClick={handleLogout}
              data-testid="terminal-logout-btn"
              className="terminal-auth-btn"
              style={{
                background: 'none',
                border: '1px solid rgba(220, 53, 69, 0.3)',
                color: 'var(--bento-status-occupied)',
                transition: 'background 0.15s ease',
              }}
            >
              Cerrar Sesión
            </button>
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          boxSizing: 'border-box',
          overflowY: 'auto',
        }}
      >
        {children}
      </main>

      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        onReenter={handleLogout}
      />
    </div>
  );
}
