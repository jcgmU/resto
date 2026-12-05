import React from 'react';
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import { FeatureFlagProviderRoot, StaticFeatureFlagProvider } from '@packages/ui-components';
import { OrderDTO } from '@packages/shared-types';
import TerminalMonitorPage from '../src/app/(terminal)/monitor/page';
import { ApiClient } from '../src/lib/api';
import * as realtimeModule from '../src/lib/realtime';

describe('/monitor: resolución del label real de mesa con respuesta proyectada { tableId, label }', () => {
  const projectedTables = [
    { tableId: 'table-1791762875669-723', label: 'Terraza 4' },
    { tableId: 'table-1791762875669-888', label: 'Barra VIP' },
  ];

  const kitchenOrder: OrderDTO = {
    id: 'ord-kitchen-1',
    tenantId: 't-1',
    sessionId: 's-1',
    tableId: 'table-1791762875669-723',
    status: 'PLACED',
    kitchenStatus: 'PLACED',
    total: 35,
    items: [
      {
        id: 'item-k-1',
        productId: 'prod-k-1',
        productName: 'Hamburguesa Doble',
        unitPrice: 35,
        quantity: 1,
        destination: 'kitchen',
      },
    ],
    createdAt: new Date().toISOString(),
  };

  const barOrder: OrderDTO = {
    id: 'ord-bar-1',
    tenantId: 't-1',
    sessionId: 's-2',
    tableId: 'table-1791762875669-888',
    status: 'PLACED',
    barStatus: 'PLACED',
    total: 18,
    items: [
      {
        id: 'item-b-1',
        productId: 'prod-b-1',
        productName: 'Mojito Clásico',
        unitPrice: 18,
        quantity: 1,
        destination: 'bar',
      },
    ],
    createdAt: new Date().toISOString(),
  };

  let socketSpy: jest.SpyInstance;
  let apiSpy: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('token', 'monitor-token');

    const mockSocket = {
      on: jest.fn(),
      disconnect: jest.fn(),
    };
    socketSpy = jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    apiSpy = jest.spyOn(ApiClient, 'request').mockImplementation(async (url: string) => {
      if (url === '/v1/tables') return projectedTables;
      if (url === '/v1/orders') return [kitchenOrder, barOrder];
      if (url === '/v1/service-calls') return [];
      if (url === '/v1/tenant/settings') return { estimatedPrepMinutes: 18 };
      return [];
    });
  });

  afterEach(() => {
    socketSpy.mockRestore();
    apiSpy.mockRestore();
    localStorage.clear();
  });

  test('muestra el label real de la mesa en Monitor de Cocina (kitchen) cuando /v1/tables devuelve solo { tableId, label }', async () => {
    localStorage.setItem('resto_user', JSON.stringify({ role: 'MONITOR', monitorKind: 'kitchen' }));
    const provider = new StaticFeatureFlagProvider({ 'kitchen-display': true });

    await act(async () => {
      render(
        <FeatureFlagProviderRoot provider={provider}>
          <TerminalMonitorPage />
        </FeatureFlagProviderRoot>
      );
    });

    expect(apiSpy).toHaveBeenCalledWith('/v1/tables');
    expect(screen.getByTestId('kds-monitor-title')).toHaveTextContent('Monitor de Cocina');
    expect(screen.getByText('Terraza 4')).toBeInTheDocument();
    expect(screen.getByText(/Hamburguesa Doble/)).toBeInTheDocument();
    expect(screen.queryByText('table-1791762875669-723')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mesa · 669723/)).not.toBeInTheDocument();
  });

  test('muestra el label real de la mesa en Monitor de Bar (bar) cuando /v1/tables devuelve solo { tableId, label }', async () => {
    localStorage.setItem('resto_user', JSON.stringify({ role: 'MONITOR', monitorKind: 'bar' }));
    const provider = new StaticFeatureFlagProvider({ 'kitchen-display': true });

    await act(async () => {
      render(
        <FeatureFlagProviderRoot provider={provider}>
          <TerminalMonitorPage />
        </FeatureFlagProviderRoot>
      );
    });

    expect(apiSpy).toHaveBeenCalledWith('/v1/tables');
    expect(screen.getByTestId('kds-monitor-title')).toHaveTextContent('Monitor de Bar');
    expect(screen.getByText('Barra VIP')).toBeInTheDocument();
    expect(screen.getByText(/Mojito Clásico/)).toBeInTheDocument();
    expect(screen.queryByText('table-1791762875669-888')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mesa · 669888/)).not.toBeInTheDocument();
  });
});
