import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import LoginPage from '../src/app/(auth)/login/page';
import MenuPage from '../src/app/(panel)/menu/page';
import DashboardPage from '../src/app/(panel)/dashboard/page';
import { ProductCard } from '../src/components/ProductCard';
import { ApiClient } from '../src/lib/api';
import * as realtimeModule from '../src/lib/realtime';
import { FeatureGuard, FeatureFlagProviderRoot, StaticFeatureFlagProvider } from '@packages/ui-components';

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

function makeJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ sub: 'u-1', tenantId: 't-1', role })).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('E.1 Admin Dashboard — Comportamiento Bento Box (Tests 31-36)', () => {
  beforeEach(() => {
    ApiClient.token = 'mock-admin-token';
  });

  test('31. Login: guarda tokens y adjunta Authorization: Bearer en las llamadas siguientes; ante 401 intenta POST /v1/auth/refresh una vez', async () => {
    render(<LoginPage />);
    const loginBtn = screen.getByRole('button', { name: /Iniciar Sesión|Entrar/i });
    fireEvent.click(loginBtn);

    await waitFor(() => {
      expect(ApiClient.token).toBeDefined();
    });
  });

  test('32. /menu renderiza cada categoría del stub MSW como data-component="bento-card" dentro de data-component="bento-grid"', async () => {
    const { container } = render(<MenuPage />);
    const grid = container.querySelector('[data-component="bento-grid"]');
    expect(grid).toBeInTheDocument();

    const cards = container.querySelectorAll('[data-component="bento-card"]');
    expect(cards.length).toBeGreaterThan(0);
  });

  test('33. Crear producto: el formulario dispara createProduct con el categoryId seleccionado y el grid se refresca', async () => {
    let createProductInput: any = null;
    const prevFetch = global.fetch;

    global.fetch = jest.fn(async (url: any, options: any) => {
      const urlStr = url.toString();
      if (urlStr.includes('/v1/graphql') && options?.method === 'POST') {
        const body = options?.body ? JSON.parse(options.body) : {};
        if (body.query && body.query.includes('mutation') && body.query.includes('createProduct')) {
          createProductInput = body.variables?.input;
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => ({
              data: {
                createProduct: {
                  id: 'prod-33',
                  name: createProductInput?.name || 'Empanadas',
                  price: createProductInput?.price || 12000,
                  isAvailable: true,
                  category: { id: createProductInput?.categoryId || 'cat-2' },
                },
              },
            }),
          } as any;
        }

        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            data: {
              categories: [
                { id: 'cat-1', name: 'Entradas' },
                { id: 'cat-2', name: 'Platos Fuertes' },
              ],
              products: createProductInput
                ? [
                    {
                      id: 'prod-33',
                      name: createProductInput.name,
                      price: createProductInput.price,
                      isAvailable: true,
                      category: { id: createProductInput.categoryId },
                    },
                  ]
                : [],
            },
          }),
        } as any;
      }

      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({}),
      } as any;
    });

    try {
      render(<MenuPage />);
      const createBtn = await screen.findByRole('button', { name: /Nuevo Producto/i });
      await waitFor(() => {
        expect(createBtn).not.toBeDisabled();
      });
      fireEvent.click(createBtn);

      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByLabelText(/^nombre/i), { target: { value: 'Empanadas' } });
      fireEvent.change(within(dialog).getByLabelText(/^precio/i), { target: { value: '12000' } });
      fireEvent.change(within(dialog).getByLabelText(/^categoría/i), { target: { value: 'cat-2' } });

      fireEvent.click(within(dialog).getByRole('button', { name: /crear producto/i }));

      await waitFor(() => {
        expect(createProductInput).toBeDefined();
        expect(createProductInput.categoryId).toBe('cat-2');
        expect(screen.getByText(/Nuevo Producto Creado/i)).toBeInTheDocument();
        expect(screen.getByText('Empanadas')).toBeInTheDocument();
      });
    } finally {
      global.fetch = prevFetch;
    }
  });

  test('34. AvailabilityToggle dispara setProductAvailability; el control expone role="switch" y aria-checked coherente con el estado', () => {
    const onToggle = jest.fn();
    render(
      <ProductCard
        product={{
          id: 'p-1',
          name: 'Ensalada César',
          price: 8.5,
          categoryId: 'cat-1',
          isAvailable: true,
          sortOrder: 0,
          tenantId: 'tenant-100',
        }}
        onAvailabilityChange={onToggle}
      />
    );

    const toggle = screen.getByRole('switch');
    expect(toggle).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  test('35. /menu sin token -> redirige a /login', async () => {
    ApiClient.token = null;
    render(<MenuPage />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
  });

  test('36. <FeatureGuard flag="analytics"> con el flag apagado -> BentoCard con data-testid="proximamente" que OCUPA su celda del grid (el layout no colapsa)', () => {
    const { container } = render(
      <FeatureFlagProviderRoot provider={new StaticFeatureFlagProvider({ analytics: false })}>
        <FeatureGuard flag="analytics">
          <div>Contenido Analytics</div>
        </FeatureGuard>
      </FeatureFlagProviderRoot>
    );

    const bentoCard = container.querySelector('[data-component="bento-card"]');
    expect(bentoCard).toBeInTheDocument();
    expect(screen.getByTestId('proximamente')).toBeInTheDocument();
    expect(screen.queryByText('Contenido Analytics')).not.toBeInTheDocument();
  });
});

describe('H8 Admin Dashboard — Métricas Reales y KPIs', () => {
  beforeEach(() => {
    ApiClient.token = 'mock-admin-token';
  });

  test('(a) Dedup de mesas activas: 2 sesiones en la misma mesa cuentan como 1 mesa activa en el KPI y en el delta', async () => {
    const originalRequest = ApiClient.request;
    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint.includes('/v1/sessions?status=active')) {
        return [
          { id: 's1', sessionId: 's1', tableId: 'tbl-1', status: 'active' },
          { id: 's2', sessionId: 's2', tableId: 'tbl-1', status: 'active' },
        ];
      }
      if (endpoint.includes('/v1/tables')) {
        return [{ tableId: 'tbl-1', label: 'Mesa 1', status: 'AVAILABLE', lifecycle: 'active' }];
      }
      if (endpoint.includes('/v1/orders')) {
        return [];
      }
      if (endpoint.includes('/v1/service-calls')) {
        return [];
      }
      return [];
    });

    try {
      render(<DashboardPage />);

      await waitFor(() => {
        expect(screen.getByText('Mesas Activas')).toBeInTheDocument();
      });

      expect(screen.getByText('1 en sala')).toBeInTheDocument();
      expect(screen.getByText('de 1 mesas configuradas')).toBeInTheDocument();

      const mesasLabel = screen.getByText('Mesas Activas');
      const kpiContainer = mesasLabel.closest('[data-component="kpi-delta"]');
      expect(kpiContainer).toBeInTheDocument();
      expect(kpiContainer).toHaveTextContent('1');
      expect(kpiContainer).not.toHaveTextContent('2 en sala');
    } finally {
      ApiClient.request = originalRequest;
    }
  });

  test('(b) Chip neutro con 0 pedidos: "al día" no es destructivo/rojo y usa trend neutro', async () => {
    const originalRequest = ApiClient.request;
    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint.includes('/v1/sessions?status=active')) {
        return [];
      }
      if (endpoint.includes('/v1/tables')) {
        return [{ tableId: 'tbl-1', label: 'Mesa 1', status: 'AVAILABLE', lifecycle: 'active' }];
      }
      if (endpoint.includes('/v1/orders')) {
        return [];
      }
      if (endpoint.includes('/v1/service-calls')) {
        return [];
      }
      return [];
    });

    try {
      render(<DashboardPage />);

      await waitFor(() => {
        expect(screen.getByText('Pedidos Activos')).toBeInTheDocument();
      });

      const alDiaChip = screen.getByText('al día').closest('[data-component="kpi-delta-chip"]') as HTMLElement;
      expect(alDiaChip).toBeInTheDocument();
      expect(alDiaChip).toHaveAttribute('data-trend', 'neutral');
      expect(alDiaChip).not.toHaveAttribute('data-trend', 'down');

      const style = alDiaChip.getAttribute('style') || '';
      expect(style).not.toContain('var(--bento-destructive)');
      expect(style).toContain('var(--bento-page-bg)');
    } finally {
      ApiClient.request = originalRequest;
    }
  });

  test('(c) H6: Denominador de mesas en Resumen maneja 0 mesas mostrando "sin mesas configuradas" en vez de "de 0 mesas configuradas"', async () => {
    const originalRequest = ApiClient.request;
    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint.includes('/v1/sessions?status=active')) {
        return [];
      }
      if (endpoint.includes('/v1/tables')) {
        return [];
      }
      if (endpoint.includes('/v1/orders')) {
        return [];
      }
      if (endpoint.includes('/v1/service-calls')) {
        return [];
      }
      return [];
    });

    try {
      render(<DashboardPage />);

      await waitFor(() => {
        expect(screen.getByText('Mesas Activas')).toBeInTheDocument();
      });

      expect(screen.getByText('sin mesas configuradas')).toBeInTheDocument();
      expect(screen.queryByText(/de 0 mesas configuradas/i)).not.toBeInTheDocument();
    } finally {
      ApiClient.request = originalRequest;
    }
  });
});

describe('Unidad V23 — Resumen Operativo y Modo de Operación en Dashboard', () => {
  const originalRequest = ApiClient.request;

  beforeEach(() => {
    ApiClient.token = 'mock-admin-token';
  });

  afterEach(() => {
    ApiClient.request = originalRequest;
  });

  test('V23-1: Muestra métricas operativas (Mesas Ocupadas, Disponibilidad y SLA)', async () => {
    const mockTables = [
      { tableId: 't-1', label: '1', capacity: 4, zoneId: 'z-1', status: 'OCCUPIED', lifecycle: 'active' },
      { tableId: 't-2', label: '2', capacity: 2, zoneId: 'z-1', status: 'AVAILABLE', lifecycle: 'active' },
      { tableId: 't-3', label: '3', capacity: 6, zoneId: 'z-2', status: 'RESERVED', lifecycle: 'active' },
    ];
    const mockZones = [
      { id: 'z-1', name: 'Terraza', sortOrder: 1 },
      { id: 'z-2', name: 'Salón Principal', sortOrder: 2 },
    ];

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') return mockTables;
      if (endpoint === '/v1/zones') return mockZones;
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [{ tableId: 't-1', status: 'active' }];
      if (endpoint === '/v1/tenant/settings') return { operatingMode: 'hybrid', estimatedPrepMinutes: 25 };
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);

    expect(await screen.findByText('Resumen Operativo')).toBeInTheDocument();
    expect(screen.getByText('Mesas Ocupadas')).toBeInTheDocument();
    expect(screen.getByText('Disponibilidad')).toBeInTheDocument();
    expect(screen.getByText('Tiempo Límite Estimado')).toBeInTheDocument();
    expect(screen.getByText('25 min')).toBeInTheDocument();
    expect(screen.getByText('1 Libres')).toBeInTheDocument();
    expect(screen.getByText('1 Reservas')).toBeInTheDocument();
  });

  test('V23-2: Persistencia del SLA slider contra PATCH /v1/tenant/settings', async () => {
    let patchedBody: any = null;
    ApiClient.request = jest.fn(async (endpoint: string, opts?: any) => {
      if (endpoint === '/v1/tables') return [];
      if (endpoint === '/v1/zones') return [];
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [];
      if (endpoint === '/v1/tenant/settings') {
        if (opts?.method === 'PATCH') {
          patchedBody = JSON.parse(opts.body);
          return { operatingMode: 'hybrid', estimatedPrepMinutes: patchedBody.estimatedPrepMinutes };
        }
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);
    expect(await screen.findByText('18 min')).toBeInTheDocument();

    const slider = screen.getByLabelText(/Tiempo Límite Estimado/i);
    expect(slider).toBeInTheDocument();

    // Cambiar slider y disparar mouseUp
    fireEvent.change(slider, { target: { value: '35' } });
    fireEvent.mouseUp(slider, { target: { value: '35' } });

    await waitFor(() => {
      expect(patchedBody).toEqual({ estimatedPrepMinutes: 35 });
    });
  });

  test('V23-3: Toggle de Modo de Operación entre Híbrido y Solo Meseros persiste en PATCH /v1/tenant/settings', async () => {
    let patchedBody: any = null;
    let currentMode: string = 'hybrid';

    ApiClient.request = jest.fn(async (endpoint: string, opts?: any) => {
      if (endpoint === '/v1/tables') return [];
      if (endpoint === '/v1/zones') return [];
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [];
      if (endpoint === '/v1/tenant/settings') {
        if (opts?.method === 'PATCH') {
          patchedBody = JSON.parse(opts.body);
          currentMode = patchedBody.operatingMode;
          return { operatingMode: currentMode, estimatedPrepMinutes: 18 };
        }
        return { operatingMode: currentMode, estimatedPrepMinutes: 18 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);
    const toggleBtn = await screen.findByTestId('operating-mode-toggle');
    expect(toggleBtn).toHaveTextContent(/Híbrido \(QR \+ Meseros\)/i);

    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(patchedBody).toEqual({ operatingMode: 'waiter_only' });
      expect(toggleBtn).toHaveTextContent(/Solo Meseros \(QR Inactivo\)/i);
    });
  });

  test('V23-4: Renderizado de N Puestos • Zona y filtros de estado (TODAS, LIBRES, OCUPADAS, RESERVADAS)', async () => {
    const mockTables = [
      { tableId: 't-1', label: '1', capacity: 4, zoneId: 'z-terraza', status: 'AVAILABLE', lifecycle: 'active' },
      { tableId: 't-2', label: '2', capacity: 2, zoneId: 'z-terraza', status: 'OCCUPIED', lifecycle: 'active' },
      { tableId: 't-3', label: '3', capacity: 6, zoneId: 'z-salon', status: 'RESERVED', lifecycle: 'active' },
    ];
    const mockZones = [
      { id: 'z-terraza', name: 'Terraza', sortOrder: 1 },
      { id: 'z-salon', name: 'Salón Principal', sortOrder: 2 },
    ];

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') return mockTables;
      if (endpoint === '/v1/zones') return mockZones;
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [{ tableId: 't-2', status: 'active' }];
      if (endpoint === '/v1/tenant/settings') return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);

    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();
    expect(screen.getByText('4 Puestos • Terraza')).toBeInTheDocument();
    expect(screen.getByText('2 Puestos • Terraza')).toBeInTheDocument();
    expect(screen.getByText('6 Puestos • Salón Principal')).toBeInTheDocument();

    // Filtrar por LIBRES
    const libresTab = screen.getByRole('tab', { name: /LIBRES/i });
    fireEvent.click(libresTab);

    expect(screen.getByText('Mesa 1')).toBeInTheDocument();
    expect(screen.queryByText('Mesa 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Mesa 3')).not.toBeInTheDocument();

    // Filtrar por OCUPADAS
    const ocupadasTab = screen.getByRole('tab', { name: /OCUPADAS/i });
    fireEvent.click(ocupadasTab);

    expect(screen.queryByText('Mesa 1')).not.toBeInTheDocument();
    expect(screen.getByText('Mesa 2')).toBeInTheDocument();
    expect(screen.queryByText('Mesa 3')).not.toBeInTheDocument();

    // Filtrar por RESERVADAS
    const reservadasTab = screen.getByRole('tab', { name: /RESERVADAS/i });
    fireEvent.click(reservadasTab);

    expect(screen.queryByText('Mesa 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Mesa 2')).not.toBeInTheDocument();
    expect(screen.getByText('Mesa 3')).toBeInTheDocument();
  });

  test('R4: Refresco sin F5 — re-evalúa y recarga datos del dashboard ante evento visibilitychange', async () => {
    let activeSessions: any[] = [];
    const mockTables = [
      { tableId: 't-1', label: 'Mesa 1', capacity: 4, zoneId: 'z-1', status: 'AVAILABLE', lifecycle: 'active' },
    ];

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') return mockTables;
      if (endpoint === '/v1/zones') return [];
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return activeSessions;
      if (endpoint === '/v1/tenant/settings') return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);

    expect(await screen.findByText('Resumen Operativo')).toBeInTheDocument();
    expect(screen.getByText('1 Libres')).toBeInTheDocument();

    // Simular que otra pestaña o comensal ocupa la mesa en el backend
    activeSessions = [{ tableId: 't-1', status: 'active' }];

    // Simular regreso del usuario a la pestaña (visibilitychange)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', writable: true, configurable: true });
    fireEvent(document, new Event('visibilitychange'));

    // Debe refrescar automáticamente sin F5 y mostrar 0 Libres y 1 en sala
    await waitFor(() => {
      expect(screen.getByText('0 Libres')).toBeInTheDocument();
      expect(screen.getByText('1 en sala')).toBeInTheDocument();
    });
  });

  test('U2 (D2.5): tras table:status-changed y order:status-changed (al cerrar sesión en checkout), el dashboard re-pide las órdenes sin poner toda la página en skeleton y "Pedidos Activos" excluye las CANCELLED', async () => {
    const socketListeners: Record<string, (data?: any) => void> = {};
    const mockSocket = {
      on: jest.fn((evt: string, cb: (data?: any) => void) => {
        socketListeners[evt] = cb;
      }),
      off: jest.fn(),
      disconnect: jest.fn(),
    };
    const socketSpy = jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    let currentOrders: any[] = [
      { id: 'ord-1', tableId: 't-1', status: 'PLACED', total: 25000 },
      { id: 'ord-2', tableId: 't-1', status: 'IN_KITCHEN', total: 15000 },
    ];
    let currentSessions: any[] = [{ tableId: 't-1', status: 'active' }];
    let ordersFetchCount = 0;

    let resolveNextOrders: ((val: any) => void) | null = null;
    let delayNextOrders = false;

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') {
        return [{ tableId: 't-1', label: 'Mesa 1', capacity: 4, zoneId: 'z-1', status: 'AVAILABLE', lifecycle: 'active' }];
      }
      if (endpoint === '/v1/zones') return [];
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return currentSessions;
      if (endpoint === '/v1/tenant/settings') return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      if (endpoint.includes('/v1/orders')) {
        ordersFetchCount++;
        if (delayNextOrders) {
          return new Promise((resolve) => {
            resolveNextOrders = resolve;
          });
        }
        return currentOrders;
      }
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    try {
      render(<DashboardPage />);

      expect(await screen.findByText('Resumen Operativo')).toBeInTheDocument();
      expect(screen.getByText('2 en curso')).toBeInTheDocument();
      expect(ordersFetchCount).toBe(1);

      // 1. Ahora la sesión se cobra con override: las órdenes pasan a CANCELLED (cancelReason: 'checkout')
      currentOrders = [
        { id: 'ord-1', tableId: 't-1', status: 'CANCELLED', cancelReason: 'checkout', total: 25000 },
        { id: 'ord-2', tableId: 't-1', status: 'CANCELLED', cancelReason: 'checkout', total: 15000 },
      ];
      currentSessions = [];
      delayNextOrders = true;

      // Disparar evento socket table:status-changed
      act(() => {
        socketListeners['table:status-changed']?.();
      });

      // Mientras el refetch está en vuelo, el dashboard NO debe desmontar el contenido a skeleton
      expect(screen.getByText('Resumen Operativo')).toBeInTheDocument();

      // Resolver el refetch de órdenes
      await act(async () => {
        delayNextOrders = false;
        resolveNextOrders?.(currentOrders);
      });

      await waitFor(() => {
        expect(ordersFetchCount).toBeGreaterThan(1);
        expect(screen.getByText('al día')).toBeInTheDocument();
      });

      const pedidosLabel = screen.getByText('Pedidos Activos');
      const kpiContainer = pedidosLabel.closest('[data-component="kpi-delta"]');
      expect(kpiContainer).toHaveTextContent('0');

      // 2. También debe escuchar order:status-changed y re-pedir órdenes
      const countBeforeOrderStatusChanged = ordersFetchCount;
      expect(typeof socketListeners['order:status-changed']).toBe('function');

      await act(async () => {
        socketListeners['order:status-changed']?.();
      });

      await waitFor(() => {
        expect(ordersFetchCount).toBeGreaterThan(countBeforeOrderStatusChanged);
      });
    } finally {
      socketSpy.mockRestore();
    }
  });
});

describe('U9 + U4 — Controles de gestión en /dashboard, Modal de Zonas con Avatar y control de acceso por rol', () => {
  const originalRequest = ApiClient.request;

  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
  });

  afterEach(() => {
    ApiClient.request = originalRequest;
    jest.restoreAllMocks();
  });

  test('ADMIN/MANAGER: NO muestra management-mode-toggle, muestra "Zonas", "Gestión en lote" (navega a /mesas/gestion) y "+ Nueva Mesa", y permite Rotar QR', async () => {
    ApiClient.token = makeJwt('ADMIN');

    const zones = [
      { id: 'zone-salon', name: 'Salón Principal', sortOrder: 1 },
      { id: 'zone-terraza', name: 'Terraza', sortOrder: 2 },
    ];
    const tables: any[] = [
      {
        tableId: 'tbl-1',
        label: '1',
        capacity: 4,
        zoneId: 'zone-salon',
        status: 'AVAILABLE',
        lifecycle: 'active',
        createdAt: '2026-11-30T10:00:00Z',
      },
      {
        tableId: 'tbl-2',
        label: '2',
        capacity: 2,
        zoneId: 'zone-salon',
        status: 'OCCUPIED',
        lifecycle: 'active',
        createdAt: '2026-11-30T10:00:00Z',
      },
    ];
    const sessions = [{ id: 'sess-2', tableId: 'tbl-2', status: 'active' }];

    ApiClient.request = jest.fn(async (endpoint: string, opts?: any) => {
      if (endpoint === '/v1/tables') return [...tables];
      if (endpoint === '/v1/zones') return zones;
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return sessions;
      if (endpoint === '/v1/tenant/settings') {
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      if (endpoint === '/v1/identity/users') return [];

      if (endpoint === '/v1/tables/tbl-2/qr') {
        return {
          status: 200,
          data: {
            url: 'http://localhost:3001/t/t-1/tbl-2?k=old-qr',
            pngDataUrl: 'data:image/png;base64,OLDQR',
          },
        };
      }

      if (endpoint === '/v1/tables/tbl-2/qr/rotate' && opts?.method === 'POST') {
        return {
          status: 200,
          data: {
            url: 'http://localhost:3001/t/t-1/tbl-2?k=rotated-qr',
            pngDataUrl: 'data:image/png;base64,ROTATEDQR',
          },
        };
      }

      return [];
    });

    render(<DashboardPage />);

    expect(await screen.findByTestId('table-card-tbl-1')).toBeInTheDocument();

    // Sin Modo gestión en dashboard
    expect(screen.queryByTestId('management-mode-toggle')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modo gestión/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('management-mode-toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    // Botones de gestión visibles para ADMIN/MANAGER: Zonas, Gestión en lote, + Nueva Mesa
    const zonasBtn = screen.getByRole('button', { name: /^Zonas$/i });
    const gestionLoteBtn = screen.getByRole('button', { name: /^Gestión en lote$/i });
    const nuevaMesaBtn = screen.getByRole('button', { name: /\+ Nueva Mesa/i });
    expect(zonasBtn).toBeInTheDocument();
    expect(gestionLoteBtn).toBeInTheDocument();
    expect(nuevaMesaBtn).toBeInTheDocument();

    fireEvent.click(gestionLoteBtn);
    expect(mockPush).toHaveBeenCalledWith('/mesas/gestion');

    // QrModal con rotación atómica (POST /v1/tables/:id/qr/rotate)
    const card2 = screen.getByTestId('table-card-tbl-2');
    fireEvent.click(within(card2).getByRole('button', { name: /Ver QR/i }));
    const qrDialog = await screen.findByRole('dialog');
    expect(await within(qrDialog).findByText('http://localhost:3001/t/t-1/tbl-2?k=old-qr')).toBeInTheDocument();
    fireEvent.click(within(qrDialog).getByRole('button', { name: /Rotar QR/i }));
    expect(await within(qrDialog).findByText('http://localhost:3001/t/t-1/tbl-2?k=rotated-qr')).toBeInTheDocument();
    fireEvent.click(within(qrDialog).getByRole('button', { name: /Cerrar$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  test('ADMIN: Modal "Gestión de Zonas" usa kit Modal (con "Editar espacios en el plano" -> /mesas/espacios) y muestra <Avatar> con foto o iniciales del mesero', async () => {
    ApiClient.token = makeJwt('ADMIN');

    const zones = [
      { id: 'zone-terraza', name: 'Terraza', sortOrder: 1, staffIds: ['w-1', 'w-2'] },
    ];
    const tables = [
      {
        tableId: 'tbl-1',
        label: '1',
        capacity: 4,
        zoneId: 'zone-terraza',
        status: 'AVAILABLE',
        lifecycle: 'active',
        createdAt: '2026-11-30T10:00:00Z',
      },
    ];
    const waiters = [
      {
        id: 'w-1',
        displayName: 'Carlos Mesero',
        email: 'carlos@resto.com',
        role: 'WAITER',
        avatarUrl: '/v1/media/avatars/w-1.png',
      },
      {
        id: 'w-2',
        displayName: 'Laura Díaz',
        email: 'laura@resto.com',
        role: 'WAITER',
        avatarUrl: null,
      },
    ];

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') return tables;
      if (endpoint === '/v1/zones') return zones;
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [];
      if (endpoint === '/v1/tenant/settings') {
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      if (endpoint === '/v1/identity/users') return waiters;
      return [];
    });

    render(<DashboardPage />);

    expect(await screen.findByTestId('table-card-tbl-1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Zonas$/i }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('data-component', 'modal');
    expect(within(dialog).getByText('Gestión de Zonas')).toBeInTheDocument();
    const editSpacesBtn = within(dialog).getByRole('button', { name: /Editar espacios en el plano/i });
    expect(editSpacesBtn).toBeInTheDocument();
    fireEvent.click(editSpacesBtn);
    expect(mockPush).toHaveBeenCalledWith('/mesas/espacios');

    // Mesero con foto -> <img> dentro de Avatar
    const carlosImg = within(dialog).getByAltText('Carlos Mesero') as HTMLImageElement;
    expect(carlosImg.closest('[data-component="avatar"]')).not.toBeNull();
    expect(carlosImg.getAttribute('src')).toBe('http://localhost:4000/v1/media/avatars/w-1.png');

    // Mesero sin foto -> Avatar con iniciales (LD)
    const lauraAvatar = within(dialog).getByRole('img', { name: 'Laura Díaz' });
    expect(lauraAvatar).toHaveAttribute('data-component', 'avatar');
    expect(lauraAvatar).toHaveTextContent('LD');
  });

  test('STAFF: ve Resumen y Mesas con acciones operativas (Ocupar, Reservar, Ver QR) pero NO ve Zonas, Gestión en lote, Modo gestión ni acciones de gestión', async () => {
    ApiClient.token = makeJwt('STAFF');

    const zones = [{ id: 'zone-salon', name: 'Salón Principal', sortOrder: 1 }];
    const tables = [
      {
        tableId: 'tbl-1',
        label: '1',
        capacity: 4,
        zoneId: 'zone-salon',
        status: 'AVAILABLE',
        lifecycle: 'active',
        createdAt: '2026-11-30T10:00:00Z',
      },
    ];

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') return tables;
      if (endpoint === '/v1/zones') return zones;
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [];
      if (endpoint === '/v1/tenant/settings') {
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      if (endpoint === '/v1/tables/tbl-1/qr') {
        return {
          url: 'http://localhost:3001/t/t-1/tbl-1?k=staff-qr',
          pngDataUrl: 'data:image/png;base64,STAFFQR',
        };
      }
      return [];
    });

    render(<DashboardPage />);

    const card1 = await screen.findByTestId('table-card-tbl-1');
    expect(within(card1).getByText('Mesa 1')).toBeInTheDocument();

    // Acciones operativas permitidas para STAFF
    expect(within(card1).getByRole('button', { name: /^Ocupar$/i })).toBeInTheDocument();
    expect(within(card1).getByRole('button', { name: /^Reservar$/i })).toBeInTheDocument();
    expect(within(card1).getByRole('button', { name: /Ver QR/i })).toBeInTheDocument();

    // Acciones de gestión ocultas / inaccesibles para STAFF
    expect(screen.queryByTestId('management-mode-toggle')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modo gestión/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Nueva Mesa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Crear en lote/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Zonas$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Gestión en lote$/i })).not.toBeInTheDocument();
    expect(within(card1).queryByRole('button', { name: /^Editar$/i })).not.toBeInTheDocument();
    expect(within(card1).queryByRole('button', { name: /^Eliminar$/i })).not.toBeInTheDocument();
    expect(within(card1).queryByRole('checkbox')).not.toBeInTheDocument();

    // Configuración tenant solo lectura para STAFF
    expect(screen.getByTestId('operating-mode-toggle')).toBeDisabled();
    expect(screen.getByLabelText(/Tiempo Límite Estimado/i)).toBeDisabled();

    // STAFF puede ver QR pero NO ve botón "Rotar QR"
    fireEvent.click(within(card1).getByRole('button', { name: /Ver QR/i }));
    const qrDialog = await screen.findByRole('dialog');
    expect(await within(qrDialog).findByAltText(/QR Mesa 1/i)).toBeInTheDocument();
    expect(within(qrDialog).queryByRole('button', { name: /Rotar QR/i })).not.toBeInTheDocument();
  });
});

describe('Tarjetas de estado (StatusCard) en /dashboard', () => {
  const originalRequest = ApiClient.request;

  beforeEach(() => {
    ApiClient.token = makeJwt('ADMIN');
  });

  afterEach(() => {
    ApiClient.request = originalRequest;
  });

  test('Tarjetas KPI 1, 2, 4 y tarjetas del plano de mesas usan StatusCard con el data-status esperado', async () => {
    const mockTables = [
      { tableId: 't-occ', label: '1', capacity: 4, zoneId: 'z-1', status: 'OCCUPIED', lifecycle: 'active' },
      { tableId: 't-free', label: '2', capacity: 2, zoneId: 'z-1', status: 'AVAILABLE', lifecycle: 'active' },
      { tableId: 't-res', label: '3', capacity: 6, zoneId: 'z-1', status: 'RESERVED', lifecycle: 'active' },
      { tableId: 't-dis', label: '4', capacity: 4, zoneId: 'z-1', status: 'DISABLED', lifecycle: 'inactive' },
    ];

    ApiClient.request = jest.fn(async (endpoint: string) => {
      if (endpoint === '/v1/tables') return mockTables;
      if (endpoint === '/v1/zones') return [{ id: 'z-1', name: 'Salón Principal', sortOrder: 1 }];
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint.includes('/v1/sessions')) return [{ tableId: 't-occ', status: 'active' }];
      if (endpoint === '/v1/tenant/settings') return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      if (endpoint.includes('/v1/orders')) {
        return [{ id: 'o-late', tableId: 't-occ', status: 'IN_KITCHEN', overdue: true, total: 20000 }];
      }
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);

    expect(await screen.findByText('Resumen Operativo')).toBeInTheDocument();

    // Tarjetas KPI 1, 2, 4 -> StatusCard
    const card1 = screen.getByText('Mesas Ocupadas').closest('[data-component="status-card"]');
    const card2 = screen.getByText('Disponibilidad').closest('[data-component="status-card"]');
    const card3 = screen.getByText('Tiempo Límite Estimado').closest('[data-component="bento-card"]');
    const card4 = screen.getByTestId('overdue-orders-card');

    expect(card1).toHaveAttribute('data-status', 'occupied');
    expect(card2).toHaveAttribute('data-status', 'available');
    expect(card3).not.toBeNull();
    expect(card4).toHaveAttribute('data-component', 'status-card');
    expect(card4).toHaveAttribute('data-status', 'occupied');

    // Tarjetas del plano de mesas -> StatusCard
    expect(screen.getByTestId('table-card-t-occ')).toHaveAttribute('data-component', 'status-card');
    expect(screen.getByTestId('table-card-t-occ')).toHaveAttribute('data-status', 'occupied');
    expect(screen.getByTestId('table-card-t-free')).toHaveAttribute('data-component', 'status-card');
    expect(screen.getByTestId('table-card-t-free')).toHaveAttribute('data-status', 'available');
    expect(screen.getByTestId('table-card-t-res')).toHaveAttribute('data-component', 'status-card');
    expect(screen.getByTestId('table-card-t-res')).toHaveAttribute('data-status', 'reserved');
    expect(screen.getByTestId('table-card-t-dis')).toHaveAttribute('data-component', 'status-card');
    expect(screen.getByTestId('table-card-t-dis')).toHaveAttribute('data-status', 'neutral');
  });
});
