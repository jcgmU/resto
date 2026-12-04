import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, act } from '@testing-library/react';
import KdsPage from '../src/app/(panel)/kds/page';
import DashboardPage from '../src/app/(panel)/dashboard/page';
import CheckoutPage from '../src/app/(panel)/checkout/page';
import TerminalMeseroPage from '../src/app/(terminal)/terminal-mesero/page';
import { KdsOrderCard } from '../src/components/kds/KdsOrderCard';
import { ApiClient } from '../src/lib/api';
import * as realtimeModule from '../src/lib/realtime';
import { FeatureFlagProviderRoot, StaticFeatureFlagProvider } from '@packages/ui-components';
import type { OrderDTO, ServiceCallDTO } from '@packages/shared-types';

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
    id: 'ord-1',
    tenantId: 't-1',
    sessionId: 'sess-1',
    tableId: 'Mesa 1',
    status: 'PLACED',
    total: 25000,
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        productName: 'Hamburguesa Clásica',
        unitPrice: 25000,
        quantity: 1,
        modifiers: [],
      },
    ],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeServiceCall(overrides: Partial<ServiceCallDTO> = {}): ServiceCallDTO {
  return {
    callId: 'call-1',
    tenantId: 't-1',
    sessionId: 'sess-1',
    tableId: 'Mesa 1',
    type: 'GENERIC',
    note: 'Traer servilletas',
    status: 'pending',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function createMockSocket() {
  const listeners: Record<string, Function[]> = {};
  const socket = {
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
    hasListener: (event: string) => Boolean(listeners[event] && listeners[event].length > 0),
  };
  return socket;
}

describe('U4 — Sincronización en tiempo real de KDS y reconexión en pantallas del panel (K1-K6)', () => {
  const provider = new StaticFeatureFlagProvider({
    'kitchen-display': true,
    payments: true,
    tables: true,
    dashboard: true,
  });

  beforeEach(() => {
    localStorage.clear();
    ApiClient.token = 'staff-jwt-token';
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('K1: un order:created recibido durante una carga en curso de KDS sigue visible cuando resuelve la carga sin incluirlo', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const deferredOrders = createDeferred<{ data: OrderDTO[] }>();
    const orderOld = makeOrder({
      id: 'ord-old',
      tableId: 'Mesa 1',
      items: [
        {
          id: 'it-old',
          productId: 'p-old',
          productName: 'Sopa del Día',
          unitPrice: 12000,
          quantity: 1,
          modifiers: [],
        },
      ],
    });
    const orderNew = makeOrder({
      id: 'ord-new',
      tableId: 'Mesa 5',
      items: [
        {
          id: 'it-new',
          productId: 'p-new',
          productName: 'Pizza Margarita',
          unitPrice: 30000,
          quantity: 1,
          modifiers: [],
        },
      ],
    });

    jest.spyOn(ApiClient, 'request').mockImplementation((url: string) => {
      if (url === '/v1/orders') return deferredOrders.promise;
      if (url === '/v1/service-calls') return Promise.resolve({ data: [] });
      if (url === '/v1/tables') return Promise.resolve({ data: [] });
      if (url === '/v1/tenant/settings') return Promise.resolve({ data: { estimatedPrepMinutes: 18 } });
      return Promise.resolve({ data: [] });
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    // Mientras /v1/orders sigue pendiente, llega order:created por socket
    await act(async () => {
      await mockSocket.emitEvent('order:created', { order: orderNew });
    });

    expect(screen.getByText(/Pizza Margarita/i)).toBeInTheDocument();

    // Ahora resuelve la carga con una lista vieja que NO incluye orderNew
    await act(async () => {
      deferredOrders.resolve({ data: [orderOld] });
      await deferredOrders.promise;
    });

    await waitFor(() => {
      expect(screen.getByText(/Sopa del Día/i)).toBeInTheDocument();
      expect(screen.getByText(/Pizza Margarita/i)).toBeInTheDocument();
    });
  });

  test('K2: un order:status-changed recibido durante una carga en curso no retrocede al estado anterior cuando resuelve la carga', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const orderPlaced = makeOrder({
      id: 'ord-status-1',
      tableId: 'Mesa 2',
      status: 'PLACED',
      items: [
        {
          id: 'it-s1',
          productId: 'p-s1',
          productName: 'Lomo Saltado',
          unitPrice: 35000,
          quantity: 1,
          modifiers: [],
        },
      ],
    });

    let ordersCallCount = 0;
    const deferredReload = createDeferred<{ data: OrderDTO[] }>();

    jest.spyOn(ApiClient, 'request').mockImplementation((url: string) => {
      if (url === '/v1/orders') {
        ordersCallCount += 1;
        if (ordersCallCount === 1) {
          return Promise.resolve({ data: [orderPlaced] });
        }
        return deferredReload.promise;
      }
      if (url === '/v1/service-calls') return Promise.resolve({ data: [] });
      if (url === '/v1/tables') return Promise.resolve({ data: [] });
      if (url === '/v1/tenant/settings') return Promise.resolve({ data: { estimatedPrepMinutes: 18 } });
      return Promise.resolve({ data: [] });
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    // Esperar carga inicial: estado PLACED -> botón "Avanzar a En Cocina"
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Avanzar a En Cocina/i })).toBeInTheDocument();
    });

    // Disparar una recarga (p. ej. reconexión) cuya respuesta queda pendiente
    act(() => {
      void mockSocket.emitEvent('connect');
    });

    await waitFor(() => {
      expect(ordersCallCount).toBe(2);
    });

    // Durante la carga en curso, el pedido avanza a IN_KITCHEN por socket
    await act(async () => {
      await mockSocket.emitEvent('order:status-changed', {
        order: { ...orderPlaced, status: 'IN_KITCHEN' },
        status: 'IN_KITCHEN',
      });
    });

    expect(screen.getByRole('button', { name: /Avanzar a Listo/i })).toBeInTheDocument();

    // La carga resuelve con el snapshot viejo (PLACED)
    await act(async () => {
      deferredReload.resolve({ data: [orderPlaced] });
      await deferredReload.promise;
    });

    // Debe conservar IN_KITCHEN ("Avanzar a Listo") y NO retroceder a PLACED
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Avanzar a Listo/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Avanzar a En Cocina/i })).not.toBeInTheDocument();
  });

  test('K3: una llamada resuelta durante la carga no reaparece al llegar la lista vieja, y service-call:created no se duplica', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const call1 = makeServiceCall({
      callId: 'call-old-1',
      tableId: 'Mesa 1',
      note: 'Traer servilletas',
    });
    const call2 = makeServiceCall({
      callId: 'call-new-2',
      tableId: 'Mesa 4',
      note: 'Necesitamos cubiertos',
    });

    let callsFetchCount = 0;
    const deferredCallsReload = createDeferred<{ data: ServiceCallDTO[] }>();

    jest.spyOn(ApiClient, 'request').mockImplementation((url: string) => {
      if (url === '/v1/orders') return Promise.resolve({ data: [] });
      if (url === '/v1/service-calls') {
        callsFetchCount += 1;
        if (callsFetchCount === 1) {
          return Promise.resolve({ data: [call1] });
        }
        return deferredCallsReload.promise;
      }
      if (url === '/v1/tables') return Promise.resolve({ data: [] });
      if (url === '/v1/tenant/settings') return Promise.resolve({ data: { estimatedPrepMinutes: 18 } });
      return Promise.resolve({ data: [] });
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    await waitFor(() => {
      expect(screen.getByText(/Traer servilletas/i)).toBeInTheDocument();
    });

    // Iniciar recarga pendiente
    act(() => {
      void mockSocket.emitEvent('connect');
    });

    await waitFor(() => {
      expect(callsFetchCount).toBe(2);
    });

    // Durante la carga: se resuelve call1 y llega call2 dos veces
    await act(async () => {
      await mockSocket.emitEvent('service-call:resolved', { call: call1 });
      await mockSocket.emitEvent('service-call:created', { call: call2 });
      await mockSocket.emitEvent('service-call:created', { call: call2 });
    });

    expect(screen.queryByText(/Traer servilletas/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Necesitamos cubiertos/i)).toHaveLength(1);

    // La carga resuelve con lista vieja que aún incluye call1 y también incluye call2
    await act(async () => {
      deferredCallsReload.resolve({ data: [call1, call2] });
      await deferredCallsReload.promise;
    });

    await waitFor(() => {
      expect(screen.queryByText(/Traer servilletas/i)).not.toBeInTheDocument();
      expect(screen.getAllByText(/Necesitamos cubiertos/i)).toHaveLength(1);
    });
  });

  test('K4: la respuesta de una carga antigua que llega tarde no reemplaza el resultado de una carga más reciente', async () => {
    const mockSocket = createMockSocket();
    jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

    const deferredFirstLoad = createDeferred<{ data: OrderDTO[] }>();
    const deferredSecondLoad = createDeferred<{ data: OrderDTO[] }>();

    const staleOrder = makeOrder({
      id: 'ord-stale',
      tableId: 'Mesa 1',
      items: [
        {
          id: 'it-stale',
          productId: 'p-stale',
          productName: 'Sopa Antigua',
          unitPrice: 10000,
          quantity: 1,
          modifiers: [],
        },
      ],
    });
    const recentOrder = makeOrder({
      id: 'ord-recent',
      tableId: 'Mesa 8',
      items: [
        {
          id: 'it-recent',
          productId: 'p-recent',
          productName: 'Pasta Reciente',
          unitPrice: 28000,
          quantity: 1,
          modifiers: [],
        },
      ],
    });

    let ordersCallCount = 0;
    jest.spyOn(ApiClient, 'request').mockImplementation((url: string) => {
      if (url === '/v1/orders') {
        ordersCallCount += 1;
        return ordersCallCount === 1 ? deferredFirstLoad.promise : deferredSecondLoad.promise;
      }
      if (url === '/v1/service-calls') return Promise.resolve({ data: [] });
      if (url === '/v1/tables') return Promise.resolve({ data: [] });
      if (url === '/v1/tenant/settings') return Promise.resolve({ data: { estimatedPrepMinutes: 18 } });
      return Promise.resolve({ data: [] });
    });

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <KdsPage />
      </FeatureFlagProviderRoot>
    );

    await waitFor(() => {
      expect(ordersCallCount).toBe(1);
    });

    // Inicia segunda carga antes de que termine la primera
    act(() => {
      void mockSocket.emitEvent('connect');
    });

    await waitFor(() => {
      expect(ordersCallCount).toBe(2);
    });

    // La segunda carga (más reciente) resuelve primero
    await act(async () => {
      deferredSecondLoad.resolve({ data: [recentOrder] });
      await deferredSecondLoad.promise;
    });

    await waitFor(() => {
      expect(screen.getByText(/Pasta Reciente/i)).toBeInTheDocument();
    });

    // Ahora la primera carga (antigua) resuelve tarde
    await act(async () => {
      deferredFirstLoad.resolve({ data: [staleOrder] });
      await deferredFirstLoad.promise;
    });

    // Debe mantenerse el resultado de la carga más reciente
    expect(screen.getByText(/Pasta Reciente/i)).toBeInTheDocument();
    expect(screen.queryByText(/Sopa Antigua/i)).not.toBeInTheDocument();
  });

  test('K5: en KdsOrderCard, los minutos mostrados avanzan automáticamente cada 30s sin eventos externos', () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-01-01T12:05:00.000Z'));

      const order = makeOrder({
        id: 'ord-timer-1',
        tableId: 'Mesa 3',
        createdAt: '2026-01-01T12:00:00.000Z',
      });

      render(<KdsOrderCard order={order} tenantSlaMinutes={18} />);

      expect(screen.getByTestId('sla-counter')).toHaveTextContent('5m / 18m');

      // Avanzar 60 segundos (2 intervalos de 30s) sin re-render ni eventos
      act(() => {
        jest.advanceTimersByTime(60_000);
      });

      expect(screen.getByTestId('sla-counter')).toHaveTextContent('6m / 18m');
    } finally {
      jest.useRealTimers();
    }
  });

  describe('K6: recarga al reconectar (connect) en dashboard, checkout y terminal-mesero + disconnect al desmontar terminal-mesero', () => {
    test('K6a: DashboardPage recarga datos al dispararse el evento connect en el socket', async () => {
      const mockSocket = createMockSocket();
      jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

      const requestSpy = jest.spyOn(ApiClient, 'request').mockImplementation(async (url: string) => {
        if (url.includes('/v1/tenant/settings')) {
          return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
        }
        return [];
      });

      const { unmount } = render(
        <FeatureFlagProviderRoot provider={provider}>
          <DashboardPage />
        </FeatureFlagProviderRoot>
      );

      await waitFor(() => {
        expect(requestSpy).toHaveBeenCalledWith('/v1/sessions?status=active');
      });

      expect(mockSocket.hasListener('connect')).toBe(true);
      requestSpy.mockClear();

      await act(async () => {
        await mockSocket.emitEvent('connect');
      });

      await waitFor(() => {
        expect(requestSpy).toHaveBeenCalledWith('/v1/sessions?status=active');
      });

      unmount();
      expect(mockSocket.off).toHaveBeenCalledWith('connect', expect.any(Function));
    });

    test('K6b: CheckoutPage recarga sesiones y mesas al dispararse el evento connect en el socket', async () => {
      const mockSocket = createMockSocket();
      jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

      const requestSpy = jest.spyOn(ApiClient, 'request').mockResolvedValue([]);

      const { unmount } = render(
        <FeatureFlagProviderRoot provider={provider}>
          <CheckoutPage />
        </FeatureFlagProviderRoot>
      );

      await waitFor(() => {
        expect(requestSpy).toHaveBeenCalledWith('/v1/sessions');
      });

      expect(mockSocket.hasListener('connect')).toBe(true);
      requestSpy.mockClear();

      await act(async () => {
        await mockSocket.emitEvent('connect');
      });

      await waitFor(() => {
        expect(requestSpy).toHaveBeenCalledWith('/v1/sessions');
        expect(requestSpy).toHaveBeenCalledWith('/v1/tables');
      });

      unmount();
      expect(mockSocket.off).toHaveBeenCalledWith('connect', expect.any(Function));
    });

    test('K6c: TerminalMeseroPage recarga al dispararse connect y llama a socket.disconnect() al desmontarse', async () => {
      const mockSocket = createMockSocket();
      jest.spyOn(realtimeModule, 'connectOrdersSocket').mockReturnValue(mockSocket as any);

      const requestSpy = jest.spyOn(ApiClient, 'request').mockResolvedValue([]);

      const { unmount } = render(<TerminalMeseroPage />);

      await waitFor(() => {
        expect(requestSpy).toHaveBeenCalledWith('/v1/sessions?status=active');
      });

      expect(mockSocket.hasListener('connect')).toBe(true);
      requestSpy.mockClear();

      await act(async () => {
        await mockSocket.emitEvent('connect');
      });

      await waitFor(() => {
        expect(requestSpy).toHaveBeenCalledWith('/v1/sessions?status=active');
      });

      unmount();
      expect(mockSocket.off).toHaveBeenCalledWith('connect', expect.any(Function));
      expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
    });
  });
});
