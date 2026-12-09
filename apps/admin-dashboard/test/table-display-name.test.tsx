import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WaiterTerminalPage from '../src/app/(panel)/meseros/page';
import DashboardPage from '../src/app/(panel)/dashboard/page';
import { ApiClient } from '../src/lib/api';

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

describe('U3 — Evitar duplicación "Mesa Mesa X" con tableDisplayName', () => {
  const originalFetch = global.fetch;
  const originalRequest = ApiClient.request;

  beforeEach(() => {
    ApiClient.token = 'mock-admin-token';
    mockPush.mockClear();
    mockReplace.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    ApiClient.request = originalRequest;
  });

  test('1. /meseros: mesa etiquetada "Mesa 1" renderiza "Mesa 1" (sin "Mesa Mesa 1") y mesa "2" renderiza "Mesa 2"', async () => {
    const sampleZones = [
      { id: 'zone-salon', name: 'Salón Principal', sortOrder: 1, active: true },
    ];
    const sampleTables = [
      {
        tableId: 'tbl-1',
        label: 'Mesa 1',
        capacity: 4,
        zoneId: 'zone-salon',
        status: 'AVAILABLE' as const,
      },
      {
        tableId: 'tbl-2',
        label: '2',
        capacity: 2,
        zoneId: 'zone-salon',
        status: 'AVAILABLE' as const,
      },
    ];

    global.fetch = jest.fn(async (url: any, opts: any) => {
      const urlStr = url.toString();
      const method = opts?.method || 'GET';

      if (urlStr.includes('/v1/tables')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleTables,
        };
      }
      if (urlStr.includes('/v1/zones')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleZones,
        };
      }
      if (urlStr.includes('/v1/tenant/settings')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ operatingMode: 'hybrid', estimatedPrepMinutes: 18 }),
        };
      }
      if (urlStr.includes('/v1/sessions')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (urlStr.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (urlStr.includes('/v1/graphql') && method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ data: { categories: [], products: [] } }),
        };
      }

      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({}),
      };
    }) as any;

    render(<WaiterTerminalPage />);

    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();
    expect(screen.queryByText(/Mesa\s+Mesa\s+1/i)).not.toBeInTheDocument();
    expect(screen.getByText('Mesa 2')).toBeInTheDocument();
  });

  test('2. /dashboard: ocupar una mesa etiquetada "Mesa 5" muestra toast con "Mesa 5" y sin "Mesa Mesa 5"', async () => {
    const mockTables = [
      {
        tableId: 'tbl-5',
        label: 'Mesa 5',
        capacity: 4,
        zoneId: 'z-1',
        status: 'AVAILABLE',
        lifecycle: 'active',
      },
    ];
    const mockZones = [{ id: 'z-1', name: 'Salón Principal', sortOrder: 1 }];

    ApiClient.request = jest.fn(async (endpoint: string, opts?: any) => {
      if (endpoint === '/v1/tables') return mockTables;
      if (endpoint === '/v1/zones') return mockZones;
      if (endpoint.includes('/v1/sessions/staff-open') && opts?.method === 'POST') {
        return { session: { sessionId: 'sess-5', tableId: 'tbl-5', status: 'active' } };
      }
      if (endpoint.includes('/v1/sessions')) return [];
      if (endpoint.includes('/v1/reservations')) return [];
      if (endpoint === '/v1/tenant/settings') {
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 20 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      return [];
    });

    render(<DashboardPage />);

    const ocuparBtn = await screen.findByRole('button', { name: /^Ocupar$/i });
    fireEvent.click(ocuparBtn);

    await waitFor(() => {
      expect(screen.getByText(/Mesa 5 ocupada correctamente/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Mesa\s+Mesa\s+5/i)).not.toBeInTheDocument();
  });
});
