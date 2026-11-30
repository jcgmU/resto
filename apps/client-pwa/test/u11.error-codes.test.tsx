import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ClientMenuPage from '../src/app/t/[tenantId]/[tableId]/menu/page';
import { PwaApiClient, mapPwaErrorMessage } from '../src/lib/api';

describe('U11: Mapeo y despliegue de códigos de error de ordering/session', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    sessionStorage.clear();
    act(() => {
      PwaApiClient.clearAuth();
    });
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    sessionStorage.clear();
    act(() => {
      PwaApiClient.clearAuth();
    });
  });

  describe('1. Unit: mapPwaErrorMessage y parseo en PwaApiClient', () => {
    test('Mapea SESSION_NOT_ORDERABLE, TABLE_MISMATCH, SESSION_NOT_ACTIVE y CART_BUSY a mensajes claros en español', () => {
      expect(mapPwaErrorMessage({ code: 'SESSION_NOT_ORDERABLE', message: 'raw' }, 'fallback')).toBe(
        'La cuenta ya fue solicitada y no se pueden agregar más pedidos.'
      );
      expect(mapPwaErrorMessage({ code: 'TABLE_MISMATCH', message: 'raw' }, 'fallback')).toBe(
        'Tu sesión no corresponde a esta mesa. Escanea nuevamente el código QR de tu mesa.'
      );
      expect(mapPwaErrorMessage({ code: 'SESSION_NOT_ACTIVE', message: 'raw' }, 'fallback')).toBe(
        'Esta sesión ya fue pagada o cerrada. Escanea nuevamente el código QR si deseas iniciar un nuevo pedido.'
      );
      expect(mapPwaErrorMessage({ code: 'CART_BUSY', message: 'raw' }, 'fallback')).toBe(
        'Estamos procesando tu pedido. Intenta de nuevo en un momento.'
      );
      expect(mapPwaErrorMessage({ code: 'UNKNOWN', message: 'Detalle del servidor' }, 'fallback')).toBe(
        'Detalle del servidor'
      );
      expect(mapPwaErrorMessage({}, 'Mensaje respaldo')).toBe('Mensaje respaldo');
    });

    test('updateCartItemQuantity y removeCartItem preservan status 409 y code CART_BUSY desde { error: { code, message } }', async () => {
      PwaApiClient.guestToken = 'token-u11-api';

      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 409,
        headers: { get: () => 'application/json' },
        json: async () => ({
          error: {
            code: 'CART_BUSY',
            message: 'El carrito tiene una confirmación en curso sobre esta línea',
          },
        }),
      }) as any;

      await expect(PwaApiClient.updateCartItemQuantity('item-1', 2)).rejects.toMatchObject({
        status: 409,
        code: 'CART_BUSY',
      });

      await expect(PwaApiClient.removeCartItem('item-1')).rejects.toMatchObject({
        status: 409,
        code: 'CART_BUSY',
      });
    });
  });

  describe('2. UI en ClientMenuPage ante 409 distintos de SESSION_NOT_ORDERABLE', () => {
    const setupMenuFetch = (overrideHandler: (urlStr: string, method: string) => any) => {
      PwaApiClient.guestToken = 'token-u11-ui';
      PwaApiClient.session = {
        sessionId: 'sess-u11',
        tenantId: 't-u11',
        tableId: 'tb-u11',
        status: 'active',
      };

      const cartState = {
        tenantId: 't-u11',
        sessionId: 'sess-u11',
        items: [
          {
            cartItemId: 'item-1',
            productId: 'p-1',
            productName: 'Ajiaco Santafereño',
            unitPrice: 32000,
            quantity: 1,
            lineTotal: 32000,
          },
        ],
        total: 32000,
      };

      global.fetch = jest.fn(async (url: any, opts: any) => {
        const urlStr = url.toString();
        const method = opts?.method || 'GET';

        const override = overrideHandler(urlStr, method);
        if (override) {
          return override;
        }

        if (urlStr.includes('/v1/graphql')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => ({
              data: {
                categories: [{ id: 'cat-1', name: 'Platos' }],
                products: [
                  {
                    id: 'p-1',
                    name: 'Ajiaco Santafereño',
                    price: 32000,
                    categoryId: 'cat-1',
                    isAvailable: true,
                    modifierGroups: [],
                  },
                ],
              },
            }),
          };
        }

        if (urlStr.endsWith('/v1/cart') && method === 'GET') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => cartState,
          };
        }

        if (urlStr.endsWith('/v1/orders')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => [],
          };
        }

        return { ok: true, status: 200, json: async () => ({}) };
      }) as any;
    };

    test('CART_BUSY (409) al confirmar pedido muestra mensaje claro en español dentro del carrito y NO marca billRequested', async () => {
      setupMenuFetch((urlStr, method) => {
        if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
          return {
            ok: false,
            status: 409,
            headers: { get: () => 'application/json' },
            json: async () => ({
              error: {
                code: 'CART_BUSY',
                message: 'El carrito tiene una confirmación en curso',
              },
            }),
          };
        }
        return null;
      });

      render(<ClientMenuPage params={{ tenantId: 't-u11', tableId: 'tb-u11' }} />);

      await waitFor(() => {
        expect(screen.getByText('Ajiaco Santafereño')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('stub-cart-fab'));
      const confirmBtn = await screen.findByRole('button', { name: /enviar pedido/i });
      fireEvent.click(confirmBtn);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Estamos procesando tu pedido. Intenta de nuevo en un momento.');
      expect(screen.queryByTestId('bill-status-banner')).not.toBeInTheDocument();
    });

    test('CART_BUSY (409) al actualizar cantidad en el carrito muestra mensaje claro y mantiene el carrito intacto', async () => {
      setupMenuFetch((urlStr, method) => {
        if (urlStr.includes('/v1/cart/items/item-1') && method === 'PATCH') {
          return {
            ok: false,
            status: 409,
            headers: { get: () => 'application/json' },
            json: async () => ({
              error: {
                code: 'CART_BUSY',
                message: 'Cart busy',
              },
            }),
          };
        }
        return null;
      });

      render(<ClientMenuPage params={{ tenantId: 't-u11', tableId: 'tb-u11' }} />);

      await waitFor(() => {
        expect(screen.getByText('Ajiaco Santafereño')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('stub-cart-fab'));
      const incBtn = await screen.findByRole('button', { name: /aumentar cantidad de ajiaco santafereño/i });
      fireEvent.click(incBtn);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Estamos procesando tu pedido. Intenta de nuevo en un momento.');
      expect(screen.queryByTestId('bill-status-banner')).not.toBeInTheDocument();
    });

    test('TABLE_MISMATCH (409) al agregar al carrito muestra mensaje claro de mesa incorrecta sin marcar billRequested', async () => {
      setupMenuFetch((urlStr, method) => {
        if (urlStr.includes('/v1/cart/items') && method === 'POST') {
          return {
            ok: false,
            status: 409,
            headers: { get: () => 'application/json' },
            json: async () => ({
              error: {
                code: 'TABLE_MISMATCH',
                message: 'Table mismatch',
              },
            }),
          };
        }
        return null;
      });

      render(<ClientMenuPage params={{ tenantId: 't-u11', tableId: 'tb-u11' }} />);

      const productCard = await screen.findByText('Ajiaco Santafereño');
      fireEvent.click(productCard);

      const addBtn = await screen.findByRole('button', { name: /añadir al carrito/i });
      fireEvent.click(addBtn);

      const alert = await screen.findByTestId('cart-error-banner');
      expect(alert).toHaveTextContent(
        'Tu sesión no corresponde a esta mesa. Escanea nuevamente el código QR de tu mesa.'
      );
      expect(screen.queryByTestId('bill-status-banner')).not.toBeInTheDocument();
    });

    test('SESSION_NOT_ACTIVE (409) al confirmar pedido indica sesión ya pagada o cerrada sin mostrar Cuenta pedida', async () => {
      setupMenuFetch((urlStr, method) => {
        if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
          return {
            ok: false,
            status: 409,
            headers: { get: () => 'application/json' },
            json: async () => ({
              error: {
                code: 'SESSION_NOT_ACTIVE',
                message: 'Session already paid',
              },
            }),
          };
        }
        return null;
      });

      render(<ClientMenuPage params={{ tenantId: 't-u11', tableId: 'tb-u11' }} />);

      await waitFor(() => {
        expect(screen.getByText('Ajiaco Santafereño')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('stub-cart-fab'));
      const confirmBtn = await screen.findByRole('button', { name: /enviar pedido/i });
      fireEvent.click(confirmBtn);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/sesión ya fue pagada o cerrada/i);
      expect(screen.queryByTestId('bill-status-banner')).not.toBeInTheDocument();
    });
  });
});
