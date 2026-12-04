import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CartSheet } from '../src/components/cart';
import ClientMenuPage from '../src/app/t/[tenantId]/[tableId]/menu/page';
import { PwaApiClient } from '../src/lib/api';
import { CartItemDTO } from '@packages/shared-types';
import { server } from './setup';

const sharedModifiers = [
  {
    groupId: 'grp-salsa',
    groupName: 'Salsa',
    optionId: 'opt-verde',
    optionName: 'Salsa Verde',
    priceDelta: 1000,
  },
];

function buildDuplicateDishItems(): [CartItemDTO, CartItemDTO] {
  const line1: CartItemDTO = {
    cartItemId: 'line-1',
    productId: 'prod-tacos',
    productName: 'Tacos al Pastor',
    unitPrice: 18000,
    modifiers: sharedModifiers,
    quantity: 1,
    notes: 'Sin cebolla',
    addedAt: '2026-12-04T16:00:00.000Z',
    lineTotal: 19000,
  };

  const line2: CartItemDTO = {
    cartItemId: 'line-2',
    productId: 'prod-tacos',
    productName: 'Tacos al Pastor',
    unitPrice: 18000,
    modifiers: sharedModifiers,
    quantity: 2,
    notes: 'Alergia al maní',
    addedAt: '2026-12-04T16:01:00.000Z',
    lineTotal: 38000,
  };

  return [line1, line2];
}

describe('CartSheet — líneas del mismo plato con notas distintas', () => {
  beforeEach(() => {
    sessionStorage.clear();
    PwaApiClient.guestToken = null;
    PwaApiClient.session = null;
    server.resetHandlers();
  });

  test('renderiza y muestra visibles ambas notas para dos líneas del mismo plato con iguales modificadores', () => {
    const items = buildDuplicateDishItems();

    render(
      <CartSheet
        isOpen={true}
        onClose={() => {}}
        cart={{
          tenantId: 't-1',
          sessionId: 's-1',
          items,
          total: 57000,
        }}
      />
    );

    const noteNodes = screen.getAllByTestId('cart-item-notes');
    expect(noteNodes).toHaveLength(2);

    const firstNote = screen.getByText(/Sin cebolla/);
    const secondNote = screen.getByText(/Alergia al maní/);
    expect(firstNote).toBeVisible();
    expect(secondNote).toBeVisible();
  });

  test('al cambiar la cantidad (+ y -) de la segunda línea (line-2), llama onUpdateQuantity con el cartItemId exacto sin afectar line-1', () => {
    const items = buildDuplicateDishItems();
    const onUpdateQuantity = jest.fn();
    const onRemoveItem = jest.fn();

    render(
      <CartSheet
        isOpen={true}
        onClose={() => {}}
        cart={{
          tenantId: 't-1',
          sessionId: 's-1',
          items,
          total: 57000,
        }}
        onUpdateQuantity={onUpdateQuantity}
        onRemoveItem={onRemoveItem}
      />
    );

    const incButtons = screen.getAllByRole('button', {
      name: /aumentar cantidad de tacos al pastor/i,
    });
    expect(incButtons).toHaveLength(2);

    fireEvent.click(incButtons[1]);
    expect(onUpdateQuantity).toHaveBeenCalledTimes(1);
    expect(onUpdateQuantity).toHaveBeenCalledWith('line-2', 3);
    expect(onUpdateQuantity).not.toHaveBeenCalledWith('line-1', expect.anything());

    const decButtons = screen.getAllByRole('button', {
      name: /reducir cantidad de tacos al pastor/i,
    });
    expect(decButtons).toHaveLength(2);

    fireEvent.click(decButtons[1]);
    expect(onUpdateQuantity).toHaveBeenCalledTimes(2);
    expect(onUpdateQuantity).toHaveBeenLastCalledWith('line-2', 1);
    expect(onUpdateQuantity).not.toHaveBeenCalledWith('line-1', expect.anything());
    expect(onRemoveItem).not.toHaveBeenCalled();
  });

  test('al quitar/eliminar la primera línea (line-1), llama onRemoveItem con el cartItemId exacto (line-1)', () => {
    const items = buildDuplicateDishItems();
    const onUpdateQuantity = jest.fn();
    const onRemoveItem = jest.fn();

    render(
      <CartSheet
        isOpen={true}
        onClose={() => {}}
        cart={{
          tenantId: 't-1',
          sessionId: 's-1',
          items,
          total: 57000,
        }}
        onUpdateQuantity={onUpdateQuantity}
        onRemoveItem={onRemoveItem}
      />
    );

    const decButtons = screen.getAllByRole('button', {
      name: /reducir cantidad de tacos al pastor/i,
    });
    fireEvent.click(decButtons[0]);

    expect(screen.getByText('¿Eliminar?')).toBeVisible();
    expect(onRemoveItem).not.toHaveBeenCalled();

    const confirmBtn = screen.getByRole('button', {
      name: /confirmar eliminar tacos al pastor/i,
    });
    fireEvent.click(confirmBtn);

    expect(onRemoveItem).toHaveBeenCalledTimes(1);
    expect(onRemoveItem).toHaveBeenCalledWith('line-1');
    expect(onRemoveItem).not.toHaveBeenCalledWith('line-2');
    expect(onUpdateQuantity).not.toHaveBeenCalled();
  });

  test('ClientMenuPage envía PATCH /v1/cart/items/line-2 y DELETE /v1/cart/items/line-1 con los cartItemId exactos', async () => {
    PwaApiClient.guestToken = 'token-cart-notes';
    PwaApiClient.session = { sessionId: 'sess-notes', tableId: 'tb-1', tenantId: 't-1' };

    const [line1, line2] = buildDuplicateDishItems();
    const cartState = {
      tenantId: 't-1',
      sessionId: 'sess-notes',
      items: [line1, line2],
      total: 57000,
    };

    const apiCalls: Array<{ url: string; method: string; body?: unknown }> = [];

    server.use((url: string, options: any) => {
      const method = options?.method || 'GET';
      const parsedBody = options?.body ? JSON.parse(options.body) : undefined;
      apiCalls.push({ url, method, body: parsedBody });

      if (url.includes('/graphql') && method === 'POST') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            data: {
              categories: [{ id: 'cat-1', name: 'Platos' }],
              products: [
                {
                  id: 'prod-tacos',
                  name: 'Tacos al Pastor',
                  price: 18000,
                  categoryId: 'cat-1',
                  isAvailable: true,
                  modifierGroups: [],
                },
              ],
            },
          }),
        };
      }

      if (url.endsWith('/v1/cart') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ ...cartState, items: [...cartState.items] }),
        };
      }

      if (url.includes('/v1/cart/items/line-2') && method === 'PATCH') {
        const qty = parsedBody.quantity;
        cartState.items = cartState.items.map((it) =>
          it.cartItemId === 'line-2' ? { ...it, quantity: qty, lineTotal: qty * 19000 } : it
        );
        cartState.total = cartState.items.reduce((acc, it) => acc + it.lineTotal, 0);
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ ...cartState, items: [...cartState.items] }),
        };
      }

      if (url.includes('/v1/cart/items/line-1') && method === 'DELETE') {
        cartState.items = cartState.items.filter((it) => it.cartItemId !== 'line-1');
        cartState.total = cartState.items.reduce((acc, it) => acc + it.lineTotal, 0);
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ ...cartState, items: [...cartState.items] }),
        };
      }

      return undefined;
    });

    const { unmount } = render(<ClientMenuPage params={{ tenantId: 't-1', tableId: 'tb-1' }} />);

    await waitFor(() => {
      expect(screen.getByText('Tacos al Pastor')).toBeInTheDocument();
    });

    const fab = screen.getByTestId('stub-cart-fab');
    fireEvent.click(fab);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Sin cebolla/)).toBeVisible();
    expect(within(dialog).getByText(/Alergia al maní/)).toBeVisible();

    const incButtons = within(dialog).getAllByRole('button', {
      name: /aumentar cantidad de tacos al pastor/i,
    });
    fireEvent.click(incButtons[1]);

    await waitFor(() => {
      const patchLine2 = apiCalls.find(
        (c) => c.method === 'PATCH' && c.url.includes('/v1/cart/items/line-2')
      );
      expect(patchLine2).toBeDefined();
      expect(patchLine2?.body).toEqual({ quantity: 3 });
    });

    expect(
      apiCalls.some((c) => c.method === 'PATCH' && c.url.includes('/v1/cart/items/line-1'))
    ).toBe(false);
    expect(within(dialog).getByText(/Sin cebolla/)).toBeVisible();

    const decButtons = within(dialog).getAllByRole('button', {
      name: /reducir cantidad de tacos al pastor/i,
    });
    fireEvent.click(decButtons[0]);

    const confirmBtn = within(dialog).getByRole('button', {
      name: /confirmar eliminar tacos al pastor/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const deleteLine1 = apiCalls.find(
        (c) => c.method === 'DELETE' && c.url.includes('/v1/cart/items/line-1')
      );
      expect(deleteLine1).toBeDefined();
      expect(within(dialog).queryByText(/Sin cebolla/)).not.toBeInTheDocument();
    });

    expect(
      apiCalls.some((c) => c.method === 'DELETE' && c.url.includes('/v1/cart/items/line-2'))
    ).toBe(false);
    expect(within(dialog).getByText(/Alergia al maní/)).toBeVisible();

    unmount();
  });
});
