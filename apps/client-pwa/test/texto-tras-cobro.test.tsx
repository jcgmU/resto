import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ClientMenuPage from '../src/app/t/[tenantId]/[tableId]/menu/page';
import { PwaApiClient } from '../src/lib/api';
import { FeatureFlagProviderRoot, StaticFeatureFlagProvider } from '@packages/ui-components';

describe('texto-tras-cobro: avisos de cuenta y mesero al cobrarse un pedido sin entregar', () => {
  const provider = new StaticFeatureFlagProvider({ payments: true });
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.useFakeTimers();
    sessionStorage.clear();
    PwaApiClient.guestToken = 'guest-token-ttc';
    PwaApiClient.session = {
      sessionId: 'sess-ttc-1',
      tenantId: 'tenant-1',
      tableId: 'Mesa 4',
      status: 'active',
    };
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    sessionStorage.clear();
    PwaApiClient.clearAuth();
  });

  test('U1: con pedido confirmado en PLACED ambos avisos dicen "Tu pedido sigue en preparación"; al pasar a CANCELLED (cancelReason="checkout") sin recargar, ninguno lo dice y el mesero dice "En breve se acercará a tu mesa"', async () => {
    let cartState: any = {
      cartId: 'cart-ttc-1',
      sessionId: 'sess-ttc-1',
      items: [],
      total: 0,
    };
    let currentOrder: any = null;

    global.fetch = jest.fn(async (url: any, opts: any = {}) => {
      const urlStr = url.toString();

      if (urlStr.includes('/v1/graphql')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            data: {
              categories: [{ id: 'cat-1', name: 'Principales', sortOrder: 0, isActive: true }],
              products: [
                {
                  id: 'prod-bife',
                  name: 'Bife de Chorizo',
                  description: 'Corte a la parrilla',
                  price: 58000,
                  isAvailable: true,
                  sortOrder: 0,
                  category: { id: 'cat-1' },
                  modifierGroups: [],
                },
              ],
            },
          }),
        };
      }

      if (urlStr.includes('/v1/tenant/settings')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ operatingMode: 'hybrid', estimatedPrepMinutes: 22 }),
        };
      }

      if (urlStr.endsWith('/v1/cart/items') && opts?.method === 'POST') {
        cartState = {
          cartId: 'cart-ttc-1',
          sessionId: 'sess-ttc-1',
          items: [
            {
              cartItemId: 'ci-1',
              productId: 'prod-bife',
              productName: 'Bife de Chorizo',
              unitPrice: 58000,
              quantity: 1,
              modifiers: [],
              lineTotal: 58000,
            },
          ],
          total: 58000,
        };
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => cartState,
        };
      }

      if (urlStr.endsWith('/v1/cart/confirm') && opts?.method === 'POST') {
        currentOrder = {
          id: 'ord-ttc-1',
          tenantId: 'tenant-1',
          sessionId: 'sess-ttc-1',
          tableId: 'Mesa 4',
          status: 'PLACED',
          cancelReason: null,
          total: 58000,
          items: [
            {
              id: 'oi-1',
              productId: 'prod-bife',
              productName: 'Bife de Chorizo',
              unitPrice: 58000,
              quantity: 1,
              modifiers: [],
            },
          ],
          createdAt: new Date().toISOString(),
        };
        cartState = {
          cartId: 'cart-ttc-1',
          sessionId: 'sess-ttc-1',
          items: [],
          total: 0,
        };
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ ...currentOrder }),
        };
      }

      if (urlStr.endsWith('/v1/cart')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => cartState,
        };
      }

      if (urlStr.endsWith('/v1/orders/ord-ttc-1')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ ...currentOrder }),
        };
      }

      if (urlStr.endsWith('/v1/orders')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => (currentOrder ? [{ ...currentOrder }] : []),
        };
      }

      if (urlStr.includes('/v1/service-calls') && opts?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ callId: 'call-w-1', status: 'pending' }),
        };
      }

      if (urlStr.includes('/bill-request') && opts?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            sessionId: 'sess-ttc-1',
            tenantId: 'tenant-1',
            tableId: 'Mesa 4',
            status: 'billRequested',
          }),
        };
      }

      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({}) };
    }) as any;

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <ClientMenuPage params={{ tenantId: 'tenant-1', tableId: 'Mesa 4' }} />
      </FeatureFlagProviderRoot>
    );

    // 1. Añadir producto al carrito y confirmar pedido desde la propia página (llena confirmedOrder)
    const productCard = await screen.findByText('Bife de Chorizo');
    fireEvent.click(productCard);

    const addBtn = await screen.findByRole('button', { name: /añadir al carrito/i });
    fireEvent.click(addBtn);

    const cartFab = await screen.findByRole('button', { name: /carrito con 1 producto/i });
    fireEvent.click(cartFab);

    const confirmBtn = await screen.findByRole('button', { name: /enviar pedido/i });
    fireEvent.click(confirmBtn);

    // Esperar a que el pedido confirmado aparezca en la lista
    await screen.findByTestId('session-orders-list');

    // 2. Llamar al mesero y pedir la cuenta mientras el pedido está en PLACED
    fireEvent.click(screen.getByTestId('call-waiter-btn'));
    const waiterBanner = await screen.findByTestId('waiter-status-banner');
    expect(waiterBanner).toHaveTextContent('Mesero avisado. Tu pedido sigue en preparación');

    fireEvent.click(screen.getByRole('button', { name: /pedir la cuenta/i }));
    const inProgressNotice = await screen.findByTestId('order-in-progress-notice');
    expect(inProgressNotice).toHaveTextContent('Mesero avisado. Tu pedido sigue en preparación');

    // 3. Simular cobro con "Cobrar igual y cerrar pedidos" -> el seguimiento devuelve CANCELLED + cancelReason: 'checkout'
    currentOrder = {
      ...currentOrder,
      status: 'CANCELLED',
      cancelReason: 'checkout',
    };

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    await waitFor(() => {
      expect(screen.getByText('Pagado')).toBeInTheDocument();
    });

    // Ninguno de los dos avisos puede decir "Tu pedido sigue en preparación"
    expect(screen.queryByTestId('order-in-progress-notice')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tu pedido sigue en preparación/i)).not.toBeInTheDocument();

    // El aviso del mesero pasa a "En breve se acercará a tu mesa"
    expect(screen.getByTestId('waiter-status-banner')).toHaveTextContent(
      'Mesero avisado. En breve se acercará a tu mesa'
    );
  });
});
