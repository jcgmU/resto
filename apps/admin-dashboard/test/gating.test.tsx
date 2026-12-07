import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import PanelShell from '../src/app/(panel)/PanelShell';
import TerminalShell from '../src/app/(terminal)/TerminalShell';
import { ApiClient } from '../src/lib/api';
import { getHomeRouteForRole, getUserRole, isRouteAllowedForRole } from '../src/lib/auth';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let currentPathname = '/dashboard';

const mockRouter = {
  push: mockPush,
  replace: mockReplace,
};

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => currentPathname,
}));

function makeJwt(role?: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadObj: Record<string, any> = { sub: 'u-1', tenantId: 't-1' };
  if (role !== undefined) {
    payloadObj.role = role;
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return `${header}.${payload}.signature`;
}

describe('U6 [R2] + H4/H5: Gating por rol desde JWT y perfiles de terminal', () => {
  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    currentPathname = '/dashboard';
    jest.clearAllMocks();
  });

  test('1. Usuario WAITER en panel admin es redirigido a /terminal-mesero', async () => {
    ApiClient.token = makeJwt('WAITER');
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-w', email: 'mesero@resto.com', displayName: 'Carlos Mesero', role: 'WAITER' })
    );

    render(
      <PanelShell>
        <div>Contenido Protegido</div>
      </PanelShell>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/terminal-mesero');
    });
    expect(screen.queryByText('Contenido Protegido')).not.toBeInTheDocument();
  });

  test('2. Usuario CASHIER en panel admin es redirigido a /terminal-caja', async () => {
    ApiClient.token = makeJwt('CASHIER');
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-c', email: 'caja@resto.com', displayName: 'Laura Caja', role: 'CASHIER' })
    );

    render(
      <PanelShell>
        <div>Contenido Protegido</div>
      </PanelShell>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/terminal-caja');
    });
    expect(screen.queryByText('Contenido Protegido')).not.toBeInTheDocument();
  });

  test('3. Usuario MONITOR en panel admin es redirigido a /monitor', async () => {
    ApiClient.token = makeJwt('MONITOR');
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-m', email: 'monitor@resto.com', displayName: 'Monitor Cocina', role: 'MONITOR', monitorKind: 'kitchen' })
    );

    render(
      <PanelShell>
        <div>Contenido Protegido</div>
      </PanelShell>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/monitor');
    });
    expect(screen.queryByText('Contenido Protegido')).not.toBeInTheDocument();
  });

  test('4. Usuario ADMIN o MANAGER permanece en el panel y ve los módulos completos (sin Pagos en menú)', async () => {
    for (const role of ['ADMIN', 'MANAGER'] as const) {
      mockReplace.mockClear();
      ApiClient.token = makeJwt(role);
      localStorage.setItem(
        'resto_user',
        JSON.stringify({ id: `u-${role.toLowerCase()}`, email: `${role.toLowerCase()}@resto.com`, displayName: `Don ${role}`, role })
      );

      const { unmount } = render(
        <PanelShell>
          <div>Contenido Protegido {role}</div>
        </PanelShell>
      );

      await waitFor(() => {
        expect(mockReplace).not.toHaveBeenCalled();
        expect(screen.getByText(`Contenido Protegido ${role}`)).toBeInTheDocument();
        expect(screen.getByText(`Don ${role}`)).toBeInTheDocument();
        expect(screen.getAllByText('Resumen y Mesas').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Gestión del Menú').length).toBeGreaterThan(0);
        const nav = screen.getByRole('navigation', { name: /Módulos del panel/i });
        expect(nav.querySelector('a[href="/pagos"]')).toBeNull();
      });
      unmount();
    }
  });

  test('5. TerminalShell muestra "Monitor de Bar" para usuario monitor con monitorKind=bar', async () => {
    currentPathname = '/monitor';
    ApiClient.token = makeJwt('MONITOR');
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-mb', email: 'bar@resto.com', displayName: 'Bartender Alex', role: 'MONITOR', monitorKind: 'bar' })
    );

    render(
      <TerminalShell>
        <div>Vista KDS Bar</div>
      </TerminalShell>
    );

    await waitFor(() => {
      expect(screen.getByTestId('terminal-header-title')).toHaveTextContent('Monitor de Bar');
      expect(screen.getByText('Bartender Alex')).toBeInTheDocument();
      expect(screen.getByText('Vista KDS Bar')).toBeInTheDocument();
    });
  });

  test('6. TerminalShell muestra "Terminal de Mesero" para WAITER y "Terminal de Caja" para CASHIER', async () => {
    currentPathname = '/terminal-mesero';
    ApiClient.token = makeJwt('WAITER');
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-w', email: 'mesero@resto.com', displayName: 'Carlos Mesero', role: 'WAITER' })
    );

    const { unmount } = render(
      <TerminalShell>
        <div>Vista Mesero</div>
      </TerminalShell>
    );

    await waitFor(() => {
      expect(screen.getByTestId('terminal-header-title')).toHaveTextContent('Terminal de Mesero');
      expect(screen.getByText('Carlos Mesero')).toBeInTheDocument();
      expect(screen.getByText('Mesero')).toBeInTheDocument();
    });
    unmount();

    currentPathname = '/terminal-caja';
    ApiClient.token = makeJwt('CASHIER');
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-c', email: 'caja@resto.com', displayName: 'Laura Caja', role: 'CASHIER' })
    );
    render(
      <TerminalShell>
        <div>Vista Caja</div>
      </TerminalShell>
    );

    await waitFor(() => {
      expect(screen.getByTestId('terminal-header-title')).toHaveTextContent('Terminal de Caja');
      expect(screen.getByText('Laura Caja')).toBeInTheDocument();
      expect(screen.getByText('Cajero')).toBeInTheDocument();
    });
  });

  describe('H4: lib/auth y PanelShell rechazan roles ausentes, desconocidos o CUSTOMER', () => {
    test('getUserRole soporta los 7 roles del enum y devuelve null para desconocidos o inválidos', () => {
      expect(getUserRole(makeJwt('ADMIN'))).toBe('ADMIN');
      expect(getUserRole(makeJwt('manager'))).toBe('MANAGER');
      expect(getUserRole(makeJwt('STAFF'))).toBe('STAFF');
      expect(getUserRole(makeJwt('WAITER'))).toBe('WAITER');
      expect(getUserRole(makeJwt('CASHIER'))).toBe('CASHIER');
      expect(getUserRole(makeJwt('MONITOR'))).toBe('MONITOR');
      expect(getUserRole(makeJwt('CUSTOMER'))).toBe('CUSTOMER');

      expect(getUserRole(makeJwt('UNKNOWN_ROLE'))).toBeNull();
      expect(getUserRole(makeJwt('GUEST'))).toBeNull();
      expect(getUserRole(makeJwt(undefined))).toBeNull();
      expect(getUserRole('not-a-jwt')).toBeNull();
      expect(getUserRole(null)).toBeNull();
    });

    test('isRouteAllowedForRole(path, null) y rol CUSTOMER devuelven false siempre (fail-closed)', () => {
      expect(isRouteAllowedForRole('/dashboard', null)).toBe(false);
      expect(isRouteAllowedForRole('/menu', null)).toBe(false);
      expect(isRouteAllowedForRole('/kds', null)).toBe(false);
      expect(isRouteAllowedForRole('/terminal-mesero', null)).toBe(false);

      expect(isRouteAllowedForRole('/dashboard', 'CUSTOMER' as any)).toBe(false);
      expect(isRouteAllowedForRole('/menu', 'CUSTOMER' as any)).toBe(false);
      expect(isRouteAllowedForRole('/terminal-caja', 'CUSTOMER' as any)).toBe(false);
    });

    test('PanelShell redirige a /login y no renderiza contenido cuando el JWT tiene rol desconocido, ausente o CUSTOMER', async () => {
      for (const token of [makeJwt('UNKNOWN_ROLE'), makeJwt(undefined), 'plain-token', makeJwt('CUSTOMER')]) {
        mockReplace.mockClear();
        ApiClient.token = token;
        currentPathname = '/dashboard';
        localStorage.setItem(
          'resto_user',
          JSON.stringify({ displayName: 'Intento Spoof', role: 'ADMIN' })
        );

        const { unmount } = render(
          <PanelShell>
            <div>Contenido Secreto</div>
          </PanelShell>
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith('/login');
        });
        expect(screen.queryByText('Contenido Secreto')).not.toBeInTheDocument();
        unmount();
      }
    });

    test('PanelShell usa el rol del JWT aunque resto_user diga ADMIN (resto_user solo es displayName)', async () => {
      ApiClient.token = makeJwt('WAITER');
      currentPathname = '/menu';
      localStorage.setItem(
        'resto_user',
        JSON.stringify({ id: 'u-w', displayName: 'Carlos Spoof', role: 'ADMIN' })
      );

      render(
        <PanelShell>
          <div>Menu Admin</div>
        </PanelShell>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/terminal-mesero');
      });
      expect(screen.queryByText('Menu Admin')).not.toBeInTheDocument();
    });
  });

  describe('H5: TerminalShell exige rol permitido por ruta desde JWT', () => {
    test('ADMIN y MANAGER pueden acceder a las 3 terminales y ven "← Ir al Panel"', async () => {
      for (const role of ['ADMIN', 'MANAGER'] as const) {
        for (const route of ['/terminal-mesero', '/terminal-caja', '/monitor']) {
          mockReplace.mockClear();
          currentPathname = route;
          ApiClient.token = makeJwt(role);
          localStorage.setItem('resto_user', JSON.stringify({ displayName: 'Jefe' }));

          const { unmount } = render(
            <TerminalShell>
              <div>Contenido {route}</div>
            </TerminalShell>
          );

          await waitFor(() => {
            expect(screen.getByText(`Contenido ${route}`)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Ir al Panel/i })).toBeInTheDocument();
          });
          expect(mockReplace).not.toHaveBeenCalled();
          unmount();
        }
      }
    });

    test('/terminal-mesero rechaza CASHIER, MONITOR, STAFF, CUSTOMER y rol desconocido', async () => {
      const cases: Array<{ token: string; expectedRedirect: string }> = [
        { token: makeJwt('CASHIER'), expectedRedirect: '/terminal-caja' },
        { token: makeJwt('MONITOR'), expectedRedirect: '/monitor' },
        { token: makeJwt('STAFF'), expectedRedirect: '/kds' },
        { token: makeJwt('CUSTOMER'), expectedRedirect: '/login' },
        { token: makeJwt('UNKNOWN'), expectedRedirect: '/login' },
        { token: 'non-jwt-token', expectedRedirect: '/login' },
      ];

      for (const c of cases) {
        mockReplace.mockClear();
        currentPathname = '/terminal-mesero';
        ApiClient.token = c.token;
        localStorage.setItem('resto_user', JSON.stringify({ displayName: 'Usuario', role: 'WAITER' }));

        const { unmount } = render(
          <TerminalShell>
            <div>Terminal Mesero Secreta</div>
          </TerminalShell>
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith(c.expectedRedirect);
        });
        expect(screen.queryByText('Terminal Mesero Secreta')).not.toBeInTheDocument();
        unmount();
      }
    });

    test('/terminal-caja rechaza WAITER, MONITOR, STAFF y rol desconocido/CUSTOMER', async () => {
      const cases: Array<{ token: string; expectedRedirect: string }> = [
        { token: makeJwt('WAITER'), expectedRedirect: '/terminal-mesero' },
        { token: makeJwt('MONITOR'), expectedRedirect: '/monitor' },
        { token: makeJwt('STAFF'), expectedRedirect: '/kds' },
        { token: makeJwt('CUSTOMER'), expectedRedirect: '/login' },
        { token: makeJwt('UNKNOWN'), expectedRedirect: '/login' },
      ];

      for (const c of cases) {
        mockReplace.mockClear();
        currentPathname = '/terminal-caja';
        ApiClient.token = c.token;
        localStorage.setItem('resto_user', JSON.stringify({ displayName: 'Usuario', role: 'CASHIER' }));

        const { unmount } = render(
          <TerminalShell>
            <div>Terminal Caja Secreta</div>
          </TerminalShell>
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith(c.expectedRedirect);
        });
        expect(screen.queryByText('Terminal Caja Secreta')).not.toBeInTheDocument();
        unmount();
      }
    });

    test('/monitor rechaza WAITER, CASHIER, STAFF y rol desconocido/CUSTOMER', async () => {
      const cases: Array<{ token: string; expectedRedirect: string }> = [
        { token: makeJwt('WAITER'), expectedRedirect: '/terminal-mesero' },
        { token: makeJwt('CASHIER'), expectedRedirect: '/terminal-caja' },
        { token: makeJwt('STAFF'), expectedRedirect: '/kds' },
        { token: makeJwt('CUSTOMER'), expectedRedirect: '/login' },
        { token: makeJwt(undefined), expectedRedirect: '/login' },
      ];

      for (const c of cases) {
        mockReplace.mockClear();
        currentPathname = '/monitor';
        ApiClient.token = c.token;
        localStorage.setItem('resto_user', JSON.stringify({ displayName: 'Usuario', role: 'MONITOR' }));

        const { unmount } = render(
          <TerminalShell>
            <div>Monitor Secreto</div>
          </TerminalShell>
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith(c.expectedRedirect);
        });
        expect(screen.queryByText('Monitor Secreto')).not.toBeInTheDocument();
        unmount();
      }
    });
  });

  describe('U4 (Entrega 2): Gating de /mesas/gestion por rol', () => {
    test('ADMIN y MANAGER pueden acceder a /mesas/gestion en PanelShell', async () => {
      for (const role of ['ADMIN', 'MANAGER'] as const) {
        mockReplace.mockClear();
        currentPathname = '/mesas/gestion';
        ApiClient.token = makeJwt(role);
        localStorage.setItem(
          'resto_user',
          JSON.stringify({ id: `u-${role}`, displayName: `Jefe ${role}`, role })
        );

        expect(isRouteAllowedForRole('/mesas/gestion', role)).toBe(true);

        const { unmount } = render(
          <PanelShell>
            <div>Gestión en Lote {role}</div>
          </PanelShell>
        );

        await waitFor(() => {
          expect(screen.getByText(`Gestión en Lote ${role}`)).toBeInTheDocument();
        });
        expect(mockReplace).not.toHaveBeenCalled();
        unmount();
      }
    });

    test('STAFF NO tiene acceso a /mesas/gestion (mantiene /mesas) y PanelShell redirige usando su ruta hogar', async () => {
      currentPathname = '/mesas/gestion';
      ApiClient.token = makeJwt('STAFF');
      localStorage.setItem(
        'resto_user',
        JSON.stringify({ id: 'u-s', displayName: 'Operador Staff', role: 'STAFF' })
      );

      expect(isRouteAllowedForRole('/mesas', 'STAFF')).toBe(true);
      expect(isRouteAllowedForRole('/mesas/gestion', 'STAFF')).toBe(false);

      render(
        <PanelShell>
          <div>Gestión en Lote Restringida</div>
        </PanelShell>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith(getHomeRouteForRole('STAFF'));
      });
      expect(screen.queryByText('Gestión en Lote Restringida')).not.toBeInTheDocument();
    });

    test('WAITER, CASHIER y MONITOR en /mesas/gestion redirigen a sus terminales respectivos', async () => {
      const cases = [
        { role: 'WAITER' as const, target: '/terminal-mesero' },
        { role: 'CASHIER' as const, target: '/terminal-caja' },
        { role: 'MONITOR' as const, target: '/monitor' },
      ];

      for (const c of cases) {
        mockReplace.mockClear();
        currentPathname = '/mesas/gestion';
        ApiClient.token = makeJwt(c.role);
        localStorage.setItem(
          'resto_user',
          JSON.stringify({ id: `u-${c.role}`, displayName: c.role, role: c.role })
        );

        expect(isRouteAllowedForRole('/mesas/gestion', c.role)).toBe(false);

        const { unmount } = render(
          <PanelShell>
            <div>Gestión en Lote Restringida</div>
          </PanelShell>
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith(c.target);
        });
        expect(screen.queryByText('Gestión en Lote Restringida')).not.toBeInTheDocument();
        unmount();
      }
    });
  });

  describe('U3 (Entrega 3): Gating de /mesas/espacios por rol', () => {
    test('ADMIN y MANAGER pueden acceder a /mesas/espacios en PanelShell', async () => {
      for (const role of ['ADMIN', 'MANAGER'] as const) {
        mockReplace.mockClear();
        currentPathname = '/mesas/espacios';
        ApiClient.token = makeJwt(role);
        localStorage.setItem(
          'resto_user',
          JSON.stringify({ id: `u-${role}`, displayName: `Jefe ${role}`, role })
        );

        expect(isRouteAllowedForRole('/mesas/espacios', role)).toBe(true);

        const { unmount } = render(
          <PanelShell>
            <div>Editor de Espacios {role}</div>
          </PanelShell>
        );

        await waitFor(() => {
          expect(screen.getByText(`Editor de Espacios ${role}`)).toBeInTheDocument();
        });
        expect(mockReplace).not.toHaveBeenCalled();
        unmount();
      }
    });

    test('STAFF NO tiene acceso a /mesas/espacios (ni subrutas) y PanelShell redirige a /kds', async () => {
      currentPathname = '/mesas/espacios';
      ApiClient.token = makeJwt('STAFF');
      localStorage.setItem(
        'resto_user',
        JSON.stringify({ id: 'u-s', displayName: 'Operador Staff', role: 'STAFF' })
      );

      expect(isRouteAllowedForRole('/mesas', 'STAFF')).toBe(true);
      expect(isRouteAllowedForRole('/mesas/espacios', 'STAFF')).toBe(false);
      expect(isRouteAllowedForRole('/mesas/espacios/zona-1', 'STAFF')).toBe(false);

      render(
        <PanelShell>
          <div>Editor de Espacios Restringido</div>
        </PanelShell>
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith(getHomeRouteForRole('STAFF'));
      });
      expect(screen.queryByText('Editor de Espacios Restringido')).not.toBeInTheDocument();
    });
  });
});
