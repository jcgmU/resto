import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import KdsPage from '../src/app/(panel)/kds/page';
import { ApiClient } from '../src/lib/api';
import * as realtimeModule from '../src/lib/realtime';
import { FeatureFlagProviderRoot, StaticFeatureFlagProvider } from '@packages/ui-components';
import type { OrderDTO } from '@packages/shared-types';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: any) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeOrder(overrides: Partial<OrderDTO> = {}): OrderDTO {
  return {
    id: 'ord-conflict-1',
    tenantId: 't-1',
    sessionId: 'sess-1',
    tableId: 'Mesa 4',
    status: 'PLACED',
    total: 28000,
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        productName: 'Tacos al Pastor',
        unitPrice: 28000,
        quantity: 1,
        modifiers: [],
      },
    ],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function createMockSocket() {
  const listeners: Record<string, Function[]> = {};
  return {
    on: jest.fn((event: string, handler: Function) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(handler);
    }),
    off: jest.fn((event: string, handler?: Function) => {
      if (!listeners[event]) return;
      if (handler) {
        listeners[event] = listeners[event].filter((h) => h !== handler);
      } else {
        delete listeners[event];
      }
    }),
    disconnect: jest.fn(),
    emitEvent: async (event: string, ...args: any[]) => {
      const handlers = listeners[event] ? [...listeners[event]] : [];
      for (const h of handlers) {
        await h(...args);
      }
    },
  };
}

function createHttpError(status: number, message: string, code?: string) {
  const err: any = new Error(message);
  err.status = status;
  if (code) err.code = code;
  return err;
}

describe('U2 — KDS ante conflicto de estado 409 (K1-K2)', () => {
  const provider = new StaticFeatureFlagProvider({ 'kitchen-display': true });

  beforeEach(() => {
    localStorage.clear();
    ApiClient.token = 'staff-jwt-token';
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('K1: al avanzar un pedido y recibir 409, muestra el aviso exacto, recarga la lista desde el servidor y refleja el estado devuelto', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const initialOrder = makeOrder({ id: 'ord-k1', tableId: 'Mesa 4', status: 'PLACED' });
    const serverReadyOrder = makeOrder({ id: 'ord-k1', tableId: 'Mesa 4', status: 'READY' });

    let ordersGetCount = 0;
    jest.spyOn(ApiClient, 'request').mockImplementation(async (url: string, options?: any) => {
      if (url === '/v1/orders') {
        ordersGetCount += 1;
        return { data: [ordersGetCount === 1 ? initialOrder : serverReadyOrder] };
      }
      if (url === '/v1/service-calls') return { data: [] };
      if (url === '/v1/tables') return { data: [] };
      if (url === '/v1/tenant/settings') return { data: { estimatedPrepMinutes: 18 } };
      if (url === '/v1/orders/ord-k1/status' && options?.method === 'PATCH') {
        throw createHttpError(409, 'Conflicto de estado', 'ORDER_STATUS_CONFLICT');
      }
      return { data: [] };
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    const advanceBtn = await screen.findByRole('button', { name: /Avanzar a En Cocina/i });
    expect(ordersGetCount).toBe(1);

    await act(async () => {
      fireEvent.click(advanceBtn);
    });

    await waitFor(() => {
      expect(
        screen.getByText('Este pedido ya había cambiado. Actualizamos la lista.')
      ).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(ordersGetCount).toBe(2);
    });

    // El servidor devolvió READY -> botón siguiente debe ser "Avanzar a Entregado"
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Avanzar a Entregado/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Avanzar a En Cocina/i })).not.toBeInTheDocument();
  });

  test('K2(a): si llega order:status-changed con CANCELLED por socket antes de que rechace updateOrderStatus, no vuelve a PLACED', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const initialOrder = makeOrder({ id: 'ord-k2a', tableId: 'Mesa 8', status: 'PLACED' });
    const patchDeferred = createDeferred<any>();
    const reloadDeferred = createDeferred<{ data: OrderDTO[] }>();

    let ordersGetCount = 0;
    jest.spyOn(ApiClient, 'request').mockImplementation((url: string, options?: any) => {
      if (url === '/v1/orders') {
        ordersGetCount += 1;
        if (ordersGetCount === 1) {
          return Promise.resolve({ data: [initialOrder] });
        }
        return reloadDeferred.promise;
      }
      if (url === '/v1/service-calls') return Promise.resolve({ data: [] });
      if (url === '/v1/tables') return Promise.resolve({ data: [] });
      if (url === '/v1/tenant/settings') return Promise.resolve({ data: { estimatedPrepMinutes: 18 } });
      if (url === '/v1/orders/ord-k2a/status' && options?.method === 'PATCH') {
        return patchDeferred.promise;
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    const advanceBtn = await screen.findByRole('button', { name: /Avanzar a En Cocina/i });
    expect(screen.getByText('Mesa 8')).toBeInTheDocument();

    // Inicia el avance optimista a IN_KITCHEN (PATCH queda en vuelo)
    act(() => {
      fireEvent.click(advanceBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Avanzar a Listo/i })).toBeInTheDocument();
    });

    // Mientras PATCH está en vuelo, llega por socket que el pedido fue CANCELLED
    await act(async () => {
      await mockSocket.emitEvent('order:status-changed', {
        order: { ...initialOrder, status: 'CANCELLED' },
        status: 'CANCELLED',
      });
    });

    // Al estar CANCELLED, la tarjeta sale del tablero KDS
    expect(screen.queryByText('Mesa 8')).not.toBeInTheDocument();

    // Ahora rechaza el PATCH con 409 (y la recarga aún no resuelve)
    await act(async () => {
      patchDeferred.reject(createHttpError(409, 'Pedido ya cancelado', 'ORDER_STATUS_CONFLICT'));
      await Promise.resolve();
    });

    // No debe haber revertido a PLACED ni reaparecido en el tablero
    expect(screen.queryByText('Mesa 8')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Avanzar a En Cocina/i })).not.toBeInTheDocument();

    // Resolver recarga con pedido cancelado para cerrar limpiamente
    await act(async () => {
      reloadDeferred.resolve({ data: [{ ...initialOrder, status: 'CANCELLED' }] });
      await reloadDeferred.promise;
    });

    expect(screen.queryByText('Mesa 8')).not.toBeInTheDocument();
  });

  test('K2(a2): si llega order:status-changed con CANCELLED antes de un error 500, tampoco revierte a PLACED', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const initialOrder = makeOrder({ id: 'ord-k2a2', tableId: 'Mesa 9', status: 'PLACED' });
    const patchDeferred = createDeferred<any>();

    jest.spyOn(ApiClient, 'request').mockImplementation((url: string, options?: any) => {
      if (url === '/v1/orders') return Promise.resolve({ data: [initialOrder] });
      if (url === '/v1/service-calls') return Promise.resolve({ data: [] });
      if (url === '/v1/tables') return Promise.resolve({ data: [] });
      if (url === '/v1/tenant/settings') return Promise.resolve({ data: { estimatedPrepMinutes: 18 } });
      if (url === '/v1/orders/ord-k2a2/status' && options?.method === 'PATCH') {
        return patchDeferred.promise;
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    const advanceBtn = await screen.findByRole('button', { name: /Avanzar a En Cocina/i });

    act(() => {
      fireEvent.click(advanceBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Avanzar a Listo/i })).toBeInTheDocument();
    });

    await act(async () => {
      await mockSocket.emitEvent('order:status-changed', {
        order: { ...initialOrder, status: 'CANCELLED' },
        status: 'CANCELLED',
      });
    });

    expect(screen.queryByText('Mesa 9')).not.toBeInTheDocument();

    await act(async () => {
      patchDeferred.reject(createHttpError(500, 'Fallo interno'));
      await Promise.resolve();
    });

    // Sigue cancelado (no vuelve a PLACED) y muestra el error del servidor
    expect(screen.queryByText('Mesa 9')).not.toBeInTheDocument();
    expect(screen.getByText('Fallo interno')).toBeInTheDocument();
  });

  test('K2(b): un error distinto de 409 (ej. 500) muestra error y NO dispara recarga adicional de pedidos', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const initialOrder = makeOrder({ id: 'ord-k2b', tableId: 'Mesa 6', status: 'PLACED' });

    let ordersGetCount = 0;
    jest.spyOn(ApiClient, 'request').mockImplementation(async (url: string, options?: any) => {
      if (url === '/v1/orders') {
        ordersGetCount += 1;
        return { data: [initialOrder] };
      }
      if (url === '/v1/service-calls') return { data: [] };
      if (url === '/v1/tables') return { data: [] };
      if (url === '/v1/tenant/settings') return { data: { estimatedPrepMinutes: 18 } };
      if (url === '/v1/orders/ord-k2b/status' && options?.method === 'PATCH') {
        throw createHttpError(500, 'Error interno del servidor');
      }
      return { data: [] };
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    const advanceBtn = await screen.findByRole('button', { name: /Avanzar a En Cocina/i });
    expect(ordersGetCount).toBe(1);

    await act(async () => {
      fireEvent.click(advanceBtn);
    });

    await waitFor(() => {
      expect(screen.getByText('Error interno del servidor')).toBeInTheDocument();
    });

    // Revierte a PLACED normalmente al no haber cambiado por socket
    expect(screen.getByRole('button', { name: /Avanzar a En Cocina/i })).toBeInTheDocument();
    // NO dispara nueva llamada a /v1/orders
    expect(ordersGetCount).toBe(1);
    expect(
      screen.queryByText('Este pedido ya había cambiado. Actualizamos la lista.')
    ).not.toBeInTheDocument();
  });
});
