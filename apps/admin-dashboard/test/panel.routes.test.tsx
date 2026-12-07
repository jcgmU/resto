import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import DashboardPage from '../src/app/(panel)/dashboard/page';
import PagosPage from '../src/app/(panel)/pagos/page';
import AjustesPage from '../src/app/(panel)/ajustes/page';
import MenuPage from '../src/app/(panel)/menu/page';
import KdsPage from '../src/app/(panel)/kds/page';
import WaiterTerminalPage from '../src/app/(panel)/meseros/page';
import CheckoutPage from '../src/app/(panel)/checkout/page';
import { ApiClient } from '../src/lib/api';
import { FeatureFlagProviderRoot } from '@packages/ui-components';

function makeJwt(role: string, userId = 'u-admin'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, userId, tenantId: 't-1', role })
  ).toString('base64url');
  return `${header}.${payload}.signature`;
}

function renderWithFlags(ui: React.ReactElement, flags: Record<string, boolean> = {}) {
  const mockProvider = {
    isEnabled: (key: string) => Boolean(flags[key]),
    subscribe: () => () => {},
  };
  return render(
    <FeatureFlagProviderRoot provider={mockProvider as any}>
      {ui}
    </FeatureFlagProviderRoot>
  );
}

describe('U10/U12: Rutas del panel en Suite (Dashboard, Ajustes, Pagos, Menú, KDS, Meseros, Checkout)', () => {
  const originalRequest = ApiClient.request;

  beforeEach(() => {
    localStorage.clear();
    ApiClient.token = makeJwt('ADMIN');
  });

  afterEach(() => {
    ApiClient.request = originalRequest;
    jest.restoreAllMocks();
  });

  describe('/dashboard (Suite - Resumen y Mesas)', () => {
    const setupEmptyDashboardMock = () => {
      ApiClient.request = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('/v1/tenant/settings')) {
          return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
        }
        return [];
      });
    };

    test('1. Estado Loading: muestra esqueletos mientras se cargan los datos', async () => {
      ApiClient.request = jest.fn().mockImplementation(() => new Promise(() => {}));

      const { container } = render(<DashboardPage />);
      expect(container.querySelectorAll('[data-component="skeleton"]').length).toBeGreaterThan(0);
    });

    test('2. Estado Error: muestra ErrorState cuando falla la carga principal y permite reintentar', async () => {
      ApiClient.request = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('/v1/tables')) {
          throw new Error('Fallo de conexión al gateway');
        }
        return [];
      });

      render(<DashboardPage />);

      await waitFor(() => {
        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.getByText(/Fallo de conexión al gateway/i)).toBeInTheDocument();
      });

      setupEmptyDashboardMock();

      const retryBtn = screen.getByRole('button', { name: /Reintentar/i });
      fireEvent.click(retryBtn);

      await waitFor(() => {
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByText('Resumen Operativo')).toBeInTheDocument();
      });
    });

    test('3. Estado OK con datos reales: renderiza Suite con BentoCard, KPIs, Modo de Operación, Plano de Mesas y Brief', async () => {
      ApiClient.request = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('/v1/sessions?status=active')) {
          return [
            { id: 's1', sessionId: 's1', tableId: 't1', status: 'active' },
            { id: 's2', sessionId: 's2', tableId: 't2', status: 'active' },
          ];
        }
        if (url.includes('/v1/tables')) {
          return [
            { tableId: 't1', label: '1', capacity: 4, zoneId: 'z1', status: 'OCCUPIED', lifecycle: 'active' },
            { tableId: 't2', label: '2', capacity: 2, zoneId: 'z1', status: 'OCCUPIED', lifecycle: 'active' },
            { tableId: 't3', label: '3', capacity: 4, zoneId: 'z1', status: 'AVAILABLE', lifecycle: 'active' },
            { tableId: 't4', label: '4', capacity: 6, zoneId: 'z1', status: 'AVAILABLE', lifecycle: 'active' },
          ];
        }
        if (url.includes('/v1/zones')) {
          return [{ id: 'z1', name: 'Salón Principal', sortOrder: 1 }];
        }
        if (url.includes('/v1/reservations')) {
          return [];
        }
        if (url.includes('/v1/tenant/settings')) {
          return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
        }
        if (url.includes('/v1/orders')) {
          return [
            { id: 'o1', tableId: 't1', status: 'PLACED', total: 20000 },
            { id: 'o2', tableId: 't2', status: 'IN_KITCHEN', total: 35000 },
            { id: 'o3', tableId: 't1', status: 'READY', total: 15000 },
            { id: 'o4', tableId: 't2', status: 'DELIVERED', total: 40000 },
            { id: 'o5', tableId: 't2', status: 'CANCELLED', total: 10000 },
          ];
        }
        if (url.includes('/v1/service-calls')) {
          return [
            {
              id: 'sc-1',
              tableId: 't1',
              note: 'Solicita cuenta',
              status: 'pending',
              createdAt: new Date().toISOString(),
            },
          ];
        }
        return [];
      });

      const { container } = renderWithFlags(<DashboardPage />, { analytics: false });

      await waitFor(() => {
        expect(screen.getByText('Resumen Operativo')).toBeInTheDocument();
        expect(screen.getByText('Mesas Activas')).toBeInTheDocument();
        expect(screen.getByText('2')).toBeInTheDocument();
        expect(screen.getByText(/de 4 mesas configuradas/i)).toBeInTheDocument();
        expect(screen.getByText('Pedidos Activos')).toBeInTheDocument();
        expect(screen.getByText('3')).toBeInTheDocument();
      });

      // Suite usa BentoCard, StatusCard y KpiDelta (sin .glass legado)
      expect(container.querySelectorAll('[data-component="bento-card"]').length).toBeGreaterThanOrEqual(4);
      const kpis = container.querySelectorAll('[data-component="kpi-delta"]');
      expect(kpis.length).toBeGreaterThanOrEqual(2);
      expect(kpis[0].closest('[data-component="status-card"]')).not.toBeNull();
      expect(container.querySelector('.glass')).toBeNull();

      // Modo de Operación
      const modeToggle = screen.getByTestId('operating-mode-toggle');
      expect(modeToggle).toBeInTheDocument();
      expect(modeToggle).toHaveTextContent('Híbrido (QR + Meseros)');

      // Plano de Mesas
      expect(screen.getByText('Plano de Mesas')).toBeInTheDocument();
      expect(screen.getByTestId('table-card-t1')).toHaveTextContent('Mesa 1');
      expect(screen.getByTestId('table-card-t2')).toHaveTextContent('Mesa 2');
      expect(screen.getByTestId('table-card-t3')).toHaveTextContent('Mesa 3');
      expect(screen.getByTestId('table-card-t4')).toHaveTextContent('Mesa 4');

      // Brief operativo con llamada pendiente
      expect(screen.getByText(/Brief Operativo & Alertas/i)).toBeInTheDocument();
      expect(screen.getByText(/Solicita cuenta/i)).toBeInTheDocument();
      expect(screen.getByText('Pendiente')).toBeInTheDocument();
    });

    test('4. Estado Empty en brief de alertas: cuando no hay llamadas de servicio abiertas muestra EmptyState', async () => {
      setupEmptyDashboardMock();

      const { container } = render(<DashboardPage />);

      await waitFor(() => {
        expect(screen.getByText('Mesas Activas')).toBeInTheDocument();
      });

      const emptyStates = container.querySelectorAll('[data-component="empty-state"]');
      expect(emptyStates.length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Sin alertas activas')).toBeInTheDocument();
    });

    test('5. Flag "analytics" OFF: muestra Próximamente sin fabricar cifras de ejemplo', async () => {
      setupEmptyDashboardMock();

      renderWithFlags(<DashboardPage />, { analytics: false });

      await waitFor(() => {
        expect(screen.getByText('Mesas Activas')).toBeInTheDocument();
      });

      expect(screen.getByTestId('proximamente')).toBeInTheDocument();
      expect(screen.queryByText('Datos de ejemplo')).not.toBeInTheDocument();
      expect(screen.queryByText(/2\.847\.500/)).not.toBeInTheDocument();
    });

    test('6. Flag "analytics" ON: muestra Ventas del Día y Ticket Promedio con el reporte real', async () => {
      ApiClient.request = jest.fn().mockImplementation(async (url: string) => {
        if (url === '/v1/reports/sales/today') {
          return { total: '10000.00', tickets: 1, averageTicket: '10000.00' };
        }
        if (url.includes('/v1/tenant/settings')) {
          return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
        }
        return [];
      });

      renderWithFlags(<DashboardPage />, { analytics: true });

      await waitFor(() => {
        expect(screen.getByText('Mesas Activas')).toBeInTheDocument();
      });

      expect(await screen.findByText(/Ventas del Día/i)).toBeInTheDocument();
      expect(screen.getByText(/Ticket Promedio/i)).toBeInTheDocument();
      expect(screen.queryByTestId('proximamente')).not.toBeInTheDocument();
      expect(screen.queryByText(/2\.847\.500/)).not.toBeInTheDocument();
    });
  });

  describe('/ajustes (sin FeatureGuard multi-language/table-qr, con Equipo y Facturación DIAN)', () => {
    const setupAjustesMock = (invoiceMode: 'simple' | 'dian' = 'simple') => {
      const mockPatch = jest.fn().mockImplementation(async (_url: string, opts?: any) => {
        const body = opts?.body ? JSON.parse(opts.body) : {};
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 18, invoiceMode: body.invoiceMode || invoiceMode };
      });

      ApiClient.request = jest.fn().mockImplementation(async (url: string, opts?: any) => {
        if (url.includes('/v1/identity/users')) {
          return {
            status: 200,
            data: [
              { id: 'u1', displayName: 'Carlos Mesero', email: 'mesero@resto.com', role: 'WAITER', status: 'ACTIVE' },
              {
                id: 'u2',
                displayName: 'Monitor Cocina',
                email: 'monitor@resto.com',
                role: 'MONITOR',
                monitorKind: 'kitchen',
                status: 'ACTIVE',
              },
              { id: 'u3', displayName: 'Laura Caja', email: 'caja@resto.com', role: 'CASHIER', status: 'ACTIVE' },
            ],
          };
        }
        if (url.includes('/v1/tenant/settings') && opts?.method === 'PATCH') {
          return mockPatch(url, opts);
        }
        if (url.includes('/v1/tenant/settings')) {
          return { operatingMode: 'hybrid', estimatedPrepMinutes: 18, invoiceMode };
        }
        return { status: 200, data: {} };
      });

      return { mockPatch };
    };

    test('1. Renderiza directamente en BentoCard aunque multi-language y table-qr estén apagados y sin H1 duplicado', async () => {
      setupAjustesMock();

      const { container } = renderWithFlags(<AjustesPage />, {
        'multi-language': false,
        'table-qr': false,
      });

      expect(screen.queryByTestId('proximamente')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /^Ajustes$/i, level: 1 })).not.toBeInTheDocument();

      await waitFor(() => {
        expect(screen.getByText('Gestión de Equipo')).toBeInTheDocument();
      });
      expect(container.querySelector('[data-component="bento-card"]')).not.toBeNull();
    });

    test('2. Equipo: lista usuarios en tabla con roles WAITER, MONITOR y CASHIER', async () => {
      setupAjustesMock();

      renderWithFlags(<AjustesPage />);

      await waitFor(() => {
        expect(screen.getByText('Carlos Mesero')).toBeInTheDocument();
        expect(screen.getByText('Monitor Cocina')).toBeInTheDocument();
        expect(screen.getByText('Laura Caja')).toBeInTheDocument();
      });

      expect(screen.getByText('Mesero (WAITER)')).toBeInTheDocument();
      expect(screen.getByText('Monitor KDS (MONITOR)')).toBeInTheDocument();
      expect(screen.getByText('Caja (CASHIER)')).toBeInTheDocument();
    });

    test('3. Facturación: pestaña Facturación muestra Simple y DIAN via Moca y actualiza PATCH /v1/tenant/settings', async () => {
      const { mockPatch } = setupAjustesMock('simple');

      renderWithFlags(<AjustesPage />);

      await waitFor(() => {
        expect(screen.getByText('Gestión de Equipo')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('tab', { name: /Facturación/i }));

      expect(await screen.findByText('Facturación Electrónica')).toBeInTheDocument();
      expect(screen.getByText('Simple (sin DIAN)')).toBeInTheDocument();
      expect(screen.getByText('DIAN via Moca')).toBeInTheDocument();

      const dianLabel = screen.getByTestId('invoice-mode-dian');
      const dianRadio = within(dianLabel).getByRole('radio');
      fireEvent.click(dianRadio);

      await waitFor(() => {
        expect(mockPatch).toHaveBeenCalledWith(
          '/v1/tenant/settings',
          expect.objectContaining({
            method: 'PATCH',
            body: JSON.stringify({ invoiceMode: 'dian' }),
          })
        );
      });
    });
  });

  describe('/pagos', () => {
    test('1. Con flag "payments" OFF (por defecto): muestra Proximamente via FeatureGuard', () => {
      renderWithFlags(<PagosPage />, { payments: false });
      expect(screen.getByTestId('proximamente')).toBeInTheDocument();
      expect(screen.getByText(/Próximamente/i)).toBeInTheDocument();
    });

    test('2. Con flag "payments" ON: muestra vista de pagos en BentoCard y sin H1 duplicado', async () => {
      const { container } = renderWithFlags(<PagosPage />, { payments: true });
      expect(screen.queryByRole('heading', { name: /^Pagos$/i, level: 1 })).not.toBeInTheDocument();
      expect(screen.getByText(/Sin historial/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Los cobros se registran en efectivo o tarjeta desde Checkout o la Terminal de Caja/i)
      ).toBeInTheDocument();
      expect(container.querySelector('[data-component="bento-card"]')).not.toBeNull();
    });
  });

  describe('Resto de rutas operativas (/menu, /kds, /meseros, /checkout)', () => {
    test('/menu renderiza Carta y Menú con categorías', async () => {
      ApiClient.request = jest.fn().mockResolvedValue({
        status: 200,
        data: {
          data: {
            categories: [{ id: 'cat-1', name: 'Entradas', sortOrder: 1, isActive: true, destination: 'kitchen' }],
            products: [],
          },
        },
      });

      renderWithFlags(<MenuPage />);

      expect(await screen.findByRole('heading', { name: /Carta y Menú/i })).toBeInTheDocument();
      expect(await screen.findByText('Entradas')).toBeInTheDocument();
    });

    test('/kds con flag "kitchen-display" ON renderiza monitor de cocina', async () => {
      ApiClient.request = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('/v1/tenant/settings')) {
          return { estimatedPrepMinutes: 18 };
        }
        return [];
      });

      renderWithFlags(<KdsPage />, { 'kitchen-display': true });

      expect(await screen.findByTestId('kds-monitor-title')).toHaveTextContent('Pantalla de Cocina');
      expect(screen.getByText(/Monitor operativo de pedidos y llamadas de sala/i)).toBeInTheDocument();
    });

    test('/meseros renderiza el flujo guiado de 3 pasos para terminal de meseros', async () => {
      ApiClient.request = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('/v1/graphql')) {
          return { data: { categories: [], products: [] } };
        }
        if (url.includes('/v1/tenant/settings')) {
          return { operatingMode: 'hybrid' };
        }
        return [];
      });

      renderWithFlags(<WaiterTerminalPage />);

      expect(await screen.findByRole('button', { name: /1\. Seleccionar Mesa/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /2\. Agregar Productos/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /3\. Revisión y Envío/i })).toBeInTheDocument();
    });

    test('/checkout con flag "payments" ON renderiza la vista de cobro en caja', async () => {
      ApiClient.request = jest.fn().mockResolvedValue([]);

      renderWithFlags(<CheckoutPage />, { payments: true });

      expect(await screen.findByTestId('checkout-content')).toBeInTheDocument();
    });
  });
});
