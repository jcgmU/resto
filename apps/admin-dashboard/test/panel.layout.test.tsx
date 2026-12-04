import React from 'react';
import fs from 'fs';
import path from 'path';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import PanelLayout, { metadata } from '../src/app/(panel)/layout';
import LoginPage from '../src/app/(auth)/login/page';
import { ApiClient } from '../src/lib/api';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };
let mockPathname = '/kds';

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPathname,
}));

const appDir = path.join(__dirname, '..', 'src', 'app');

function makeJwt(role?: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadObj: Record<string, any> = { userId: 'u1', tenantId: 't1' };
  if (role !== undefined) {
    payloadObj.role = role;
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return `${header}.${payload}.signature`;
}

describe('U7: layout (panel) con SidebarRail + PageHeader (Línea Suite) y matriz de roles', () => {
  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    mockPush.mockClear();
    mockReplace.mockClear();
    mockPathname = '/kds';
  });

  test('con token ADMIN muestra la navegación con los 6 destinos Suite (sin /pagos) y el contenido', async () => {
    ApiClient.token = makeJwt('ADMIN');
    render(
      <PanelLayout>
        <div>Contenido KDS</div>
      </PanelLayout>,
    );
    expect(await screen.findByText('Contenido KDS')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: /Módulos del panel/i });
    const expected: Record<string, string> = {
      'Resumen y Mesas': '/dashboard',
      'Monitor de Cocina': '/kds',
      'Terminal de Meseros': '/meseros',
      'Gestión del Menú': '/menu',
      Checkout: '/checkout',
      Ajustes: '/ajustes',
    };
    for (const [label, href] of Object.entries(expected)) {
      const link = nav.querySelector(`a[href="${href}"]`);
      expect(link).not.toBeNull();
      expect(link).toHaveTextContent(label);
    }
    expect(nav.querySelector('a[href="/pagos"]')).toBeNull();
    // Verifica también la presencia del rail flotante oscuro sin /pagos (Q8)
    const rail = screen.getByRole('navigation', { name: /Navegación principal/i });
    expect(rail).toBeInTheDocument();
    expect(rail.querySelector('a[href="/pagos"]')).toBeNull();
  });

  test('marca activo el destino de la ruta actual y usa PageHeader con su título', async () => {
    ApiClient.token = makeJwt('ADMIN');
    mockPathname = '/checkout';
    render(
      <PanelLayout>
        <div>x</div>
      </PanelLayout>,
    );
    await screen.findByText('x');
    const active = screen
      .getByRole('navigation', { name: /Módulos del panel/i })
      .querySelector('a[aria-current="page"]');
    expect(active).toHaveAttribute('href', '/checkout');
    expect(screen.getByRole('banner')).toHaveTextContent('Checkout');
  });

  test('sin datos reales de pedidos activos no se renderiza ningún badge', async () => {
    ApiClient.token = makeJwt('ADMIN');
    const { container } = render(
      <PanelLayout>
        <div>x</div>
      </PanelLayout>,
    );
    await screen.findByText('x');
    expect(container.querySelector('.bento-rail__badge')).toBeNull();
  });

  test('guard: sin token redirige a /login y no pinta ni el contenido ni la navegación', async () => {
    render(
      <PanelLayout>
        <div>Panel Secreto</div>
      </PanelLayout>,
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(screen.queryByText('Panel Secreto')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
  });

  test('renderiza los 3 puntos pastel de ventana y el modo de operación', async () => {
    ApiClient.token = makeJwt('ADMIN');
    render(
      <PanelLayout>
        <div>Contenido</div>
      </PanelLayout>,
    );
    await screen.findByText('Contenido');
    expect(screen.getByTestId('pastel-dots')).toBeInTheDocument();
    expect(screen.getByText('Híbrido (QR + Meseros)')).toBeInTheDocument();
  });

  test('exporta metadata', () => {
    expect(metadata.title).toBeTruthy();
  });

  test('rutas: checkout y kds viven bajo (panel) y ya no en la raíz de app', () => {
    for (const r of ['checkout', 'kds']) {
      expect(fs.existsSync(path.join(appDir, '(panel)', r, 'page.tsx'))).toBe(true);
      expect(fs.existsSync(path.join(appDir, r))).toBe(false);
    }
    for (const r of ['menu', 'mesas']) {
      expect(fs.existsSync(path.join(appDir, '(panel)', r, 'page.tsx'))).toBe(true);
    }
  });

  test('H2: contenedor de contenido consistente en PanelShell (100% para KDS, 1200px para otras)', async () => {
    ApiClient.token = makeJwt('ADMIN');
    mockPathname = '/kds';
    const { container, rerender } = render(
      <PanelLayout>
        <div>Contenido KDS</div>
      </PanelLayout>,
    );
    await screen.findByText('Contenido KDS');
    let mainEl = container.querySelector('main');
    expect(mainEl).toHaveStyle({ maxWidth: '100%', padding: '24px' });

    mockPathname = '/dashboard';
    rerender(
      <PanelLayout>
        <div>Contenido Dashboard</div>
      </PanelLayout>,
    );
    mainEl = container.querySelector('main');
    expect(mainEl).toHaveStyle({ maxWidth: '1200px', margin: '0 auto', padding: '24px' });
  });

  test('U20: los 6 iconos del panel lateral interior tienen fill="none" y stroke="currentColor"', async () => {
    ApiClient.token = makeJwt('ADMIN');
    render(
      <PanelLayout>
        <div>Contenido Dashboard</div>
      </PanelLayout>,
    );
    await screen.findByText('Contenido Dashboard');
    const nav = screen.getByRole('navigation', { name: /Módulos del panel/i });
    const expectedHrefs = ['/dashboard', '/kds', '/meseros', '/menu', '/checkout', '/ajustes'];

    for (const href of expectedHrefs) {
      const link = nav.querySelector(`a[href="${href}"]`);
      expect(link).not.toBeNull();
      const svg = link?.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg).toHaveAttribute('fill', 'none');
      expect(svg).toHaveAttribute('stroke', 'currentColor');
    }
  });

  test('U9: media query en PanelShell oculta el panel lateral interior a <=1024px para liberar el ancho principal (H5 adapt)', async () => {
    ApiClient.token = makeJwt('ADMIN');
    const { container } = render(
      <PanelLayout>
        <div>Contenido Dashboard</div>
      </PanelLayout>,
    );
    await screen.findByText('Contenido Dashboard');
    const styleEl = container.querySelector('style');
    expect(styleEl).not.toBeNull();
    expect(styleEl?.textContent).toContain('@media (max-width: 1024px)');
    expect(styleEl?.textContent).toContain('.panel-inner-sidebar');
    expect(styleEl?.textContent).toContain('display: none !important');
    expect(container.querySelector('.panel-inner-sidebar')).toBeInTheDocument();
  });

  test('U3: botón "Cerrar sesión" en PanelShell borra resto_access_token, resto_user y resto_refresh_token de localStorage y navega a /login', async () => {
    ApiClient.token = makeJwt('ADMIN');
    ApiClient.refreshToken = 'tok-refresh';
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-1', email: 'admin@resto.com', displayName: 'Admin Demo', role: 'ADMIN' }),
    );

    render(
      <PanelLayout>
        <div>Contenido KDS</div>
      </PanelLayout>,
    );

    await screen.findByText('Contenido KDS');
    const logoutBtn = screen.getByRole('button', { name: /Cerrar sesión/i });
    expect(logoutBtn).toBeInTheDocument();
    expect(logoutBtn).toHaveStyle({ minHeight: '44px' });

    fireEvent.click(logoutBtn);

    expect(localStorage.getItem('resto_access_token')).toBeNull();
    expect(localStorage.getItem('resto_user')).toBeNull();
    expect(localStorage.getItem('resto_refresh_token')).toBeNull();
    expect(ApiClient.token).toBeNull();
    expect(ApiClient.refreshToken).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  describe('Matriz de redirecciones post-login por rol', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    test.each([
      { role: 'ADMIN', expectedPath: '/menu' },
      { role: 'MANAGER', expectedPath: '/menu' },
      { role: 'STAFF', expectedPath: '/kds' },
      { role: 'WAITER', expectedPath: '/terminal-mesero' },
      { role: 'CASHIER', expectedPath: '/terminal-caja' },
      { role: 'MONITOR', expectedPath: '/monitor' },
    ])('rol $role aterriza en $expectedPath tras login exitoso', async ({ role, expectedPath }) => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          user: { id: `u-${role}`, email: `${role.toLowerCase()}@resto.com`, displayName: role, role },
          tokens: { accessToken: makeJwt(role), refreshToken: 'refresh-tok' },
        }),
      })) as any;

      render(<LoginPage />);
      fireEvent.change(screen.getByLabelText(/Usuario o Correo/i), {
        target: { value: `${role.toLowerCase()}@resto.com` },
      });
      fireEvent.change(screen.getByLabelText(/Contraseña/i), { target: { value: 'Secret123!' } });
      fireEvent.click(screen.getByRole('button', { name: /Iniciar Sesión/i }));

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith(expectedPath);
      });
    });

    test('rol CUSTOMER tras login limpia auth y muestra error sin navegar al panel', async () => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          user: { id: 'u-cust', email: 'cliente@resto.com', displayName: 'Cliente', role: 'CUSTOMER' },
          tokens: { accessToken: makeJwt('CUSTOMER'), refreshToken: 'refresh-tok' },
        }),
      })) as any;

      render(<LoginPage />);
      fireEvent.change(screen.getByLabelText(/Usuario o Correo/i), {
        target: { value: 'cliente@resto.com' },
      });
      fireEvent.change(screen.getByLabelText(/Contraseña/i), { target: { value: 'Secret123!' } });
      fireEvent.click(screen.getByRole('button', { name: /Iniciar Sesión/i }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/no tiene permisos/i);
      expect(mockPush).not.toHaveBeenCalled();
      expect(ApiClient.token).toBeNull();
    });
  });

  describe('Matriz de navegación y control de acceso en PanelShell', () => {
    test('ADMIN y MANAGER ven los 6 ítems (sin /pagos) y pueden abrir /pagos directamente', async () => {
      for (const role of ['ADMIN', 'MANAGER'] as const) {
        mockReplace.mockClear();
        ApiClient.token = makeJwt(role);
        mockPathname = '/pagos';

        const { unmount } = render(
          <PanelLayout>
            <div>Contenido Pagos {role}</div>
          </PanelLayout>,
        );

        expect(await screen.findByText(`Contenido Pagos ${role}`)).toBeInTheDocument();
        expect(mockReplace).not.toHaveBeenCalled();
        expect(screen.getByRole('banner')).toHaveTextContent('Pagos');

        const innerNav = screen.getByRole('navigation', { name: /Módulos del panel/i });
        const railNav = screen.getByRole('navigation', { name: /Navegación principal/i });
        for (const href of ['/dashboard', '/kds', '/meseros', '/menu', '/checkout', '/ajustes']) {
          expect(innerNav.querySelector(`a[href="${href}"]`)).not.toBeNull();
          expect(railNav.querySelector(`a[href="${href}"]`)).not.toBeNull();
        }
        expect(innerNav.querySelector('a[href="/pagos"]')).toBeNull();
        expect(railNav.querySelector('a[href="/pagos"]')).toBeNull();
        unmount();
      }
    });

    test('STAFF ve Resumen y Mesas, KDS, Meseros, Checkout y Ajustes (5 ítems), y NO ve Gestión del Menú ni Pagos', async () => {
      ApiClient.token = makeJwt('STAFF');
      mockPathname = '/kds';

      render(
        <PanelLayout>
          <div>Vista STAFF</div>
        </PanelLayout>,
      );
      expect(await screen.findByText('Vista STAFF')).toBeInTheDocument();

      const innerNav = screen.getByRole('navigation', { name: /Módulos del panel/i });
      const railNav = screen.getByRole('navigation', { name: /Navegación principal/i });

      expect(innerNav).toHaveTextContent('Resumen y Mesas');
      expect(innerNav).toHaveTextContent('Monitor de Cocina');
      expect(innerNav).toHaveTextContent('Terminal de Meseros');
      expect(innerNav).toHaveTextContent('Checkout');
      expect(innerNav).toHaveTextContent('Ajustes');
      expect(innerNav).not.toHaveTextContent('Gestión del Menú');

      for (const href of ['/dashboard', '/kds', '/meseros', '/checkout', '/ajustes']) {
        expect(innerNav.querySelector(`a[href="${href}"]`)).not.toBeNull();
        expect(railNav.querySelector(`a[href="${href}"]`)).not.toBeNull();
      }
      expect(innerNav.querySelector('a[href="/menu"]')).toBeNull();
      expect(railNav.querySelector('a[href="/menu"]')).toBeNull();
      expect(innerNav.querySelector('a[href="/pagos"]')).toBeNull();
      expect(railNav.querySelector('a[href="/pagos"]')).toBeNull();
    });

    test('STAFF puede abrir /dashboard, /mesas, /kds, /meseros, /checkout y /ajustes sin redirigir a /kds', async () => {
      ApiClient.token = makeJwt('STAFF');

      for (const route of ['/dashboard', '/mesas', '/kds', '/meseros', '/checkout', '/ajustes']) {
        mockReplace.mockClear();
        mockPathname = route;

        const { unmount } = render(
          <PanelLayout>
            <div>Contenido STAFF {route}</div>
          </PanelLayout>,
        );

        expect(await screen.findByText(`Contenido STAFF ${route}`)).toBeInTheDocument();
        expect(mockReplace).not.toHaveBeenCalled();
        unmount();
      }
    });

    test('STAFF en rutas prohibidas (/menu y /pagos) redirige a /kds sin mostrar contenido ni "Sin permiso"', async () => {
      ApiClient.token = makeJwt('STAFF');

      for (const forbidden of ['/menu', '/pagos']) {
        mockReplace.mockClear();
        mockPathname = forbidden;

        const { unmount } = render(
          <PanelLayout>
            <div>Prohibido {forbidden}</div>
          </PanelLayout>,
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith('/kds');
        });
        expect(screen.queryByText(`Prohibido ${forbidden}`)).not.toBeInTheDocument();
        expect(screen.queryByText('Sin permiso')).not.toBeInTheDocument();
        unmount();
      }
    });

    test.each([
      { role: 'WAITER', target: '/terminal-mesero' },
      { role: 'CASHIER', target: '/terminal-caja' },
      { role: 'MONITOR', target: '/monitor' },
      { role: 'CUSTOMER', target: '/login' },
    ])('rol $role al intentar entrar a /pagos o /dashboard en PanelShell redirige a $target', async ({ role, target }) => {
      ApiClient.token = makeJwt(role);

      for (const route of ['/dashboard', '/pagos']) {
        mockReplace.mockClear();
        mockPathname = route;

        const { unmount } = render(
          <PanelLayout>
            <div>Contenido Restringido</div>
          </PanelLayout>,
        );

        await waitFor(() => {
          expect(mockReplace).toHaveBeenCalledWith(target);
        });
        expect(screen.queryByText('Contenido Restringido')).not.toBeInTheDocument();
        unmount();
      }
    });
  });

  test('U15: ningún ancestro del contenido de PanelLayout crea containing block para position: fixed', async () => {
    ApiClient.token = makeJwt('ADMIN');
    mockPathname = '/dashboard';

    render(
      <PanelLayout>
        <div data-testid="panel-child-probe">Contenido Dashboard</div>
      </PanelLayout>,
    );

    const child = await screen.findByTestId('panel-child-probe');
    const forbiddenProps = [
      'backdropFilter',
      'WebkitBackdropFilter',
      'filter',
      'transform',
      'perspective',
      'willChange',
      'contain',
    ] as const;

    let current: HTMLElement | null = child.parentElement;
    while (current && current !== document.body) {
      const styleMap = current.style as unknown as Record<string, string | undefined>;
      for (const prop of forbiddenProps) {
        expect(styleMap[prop] || '').toBe('');
      }
      current = current.parentElement;
    }
  });
});
