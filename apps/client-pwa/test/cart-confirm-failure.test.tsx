import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within, act, cleanup } from '@testing-library/react';
import ClientMenuPage from '../src/app/t/[tenantId]/[tableId]/menu/page';
import { PwaApiClient } from '../src/lib/api';
import { CartDTO } from '@packages/shared-types';

const mockCart: CartDTO = {
  tenantId: 't-1',
  sessionId: 'sess-confirm-fail',
  items: [
    {
      cartItemId: 'item-1',
      productId: 'prod-1',
      productName: 'Tacos al Pastor',
      unitPrice: 18000,
      modifiers: [],
      quantity: 2,
      lineTotal: 36000,
    },
  ],
  total: 36000,
};

describe('U3: ClientMenuPage — carrito visible tras fallo al confirmar y pausa de polling', () => {
  beforeEach(() => {
    sessionStorage.clear();
    PwaApiClient.guestToken = 'token-u3-test';
    PwaApiClient.session = {
      sessionId: 'sess-confirm-fail',
      tableId: 'tb-1',
      tenantId: 't-1',
      status: 'active',
    };

    jest.spyOn(PwaApiClient, 'fetchMenu').mockResolvedValue({
      categories: [{ id: 'cat-1', name: 'Platos', sortOrder: 0, isActive: true, tenantId: 't-1' }],
      products: [
        {
          id: 'prod-1',
          name: 'Tacos al Pastor',
          price: 18000,
          categoryId: 'cat-1',
          isAvailable: true,
          sortOrder: 0,
          tenantId: 't-1',
        },
      ],
    });
    jest.spyOn(PwaApiClient, 'getOrders').mockResolvedValue([]);
    jest.spyOn(PwaApiClient, 'getTenantSettings').mockResolvedValue({ operatingMode: 'hybrid' } as any);
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
    jest.restoreAllMocks();
    PwaApiClient.guestToken = null;
    PwaApiClient.session = null;
  });

  test('M1: tras un fallo al confirmar, muestra el mensaje de error y llama a getCart dejando los productos visibles en el carrito', async () => {
    const getCartSpy = jest.spyOn(PwaApiClient, 'getCart').mockResolvedValue(mockCart);
    jest.spyOn(PwaApiClient, 'confirmOrder').mockRejectedValue(
      Object.assign(new Error('No se pudo confirmar el pedido en este momento'), {
        code: 'CONFIRM_FAILED',
      })
    );

    const { unmount } = render(<ClientMenuPage params={{ tenantId: 't-1', tableId: 'tb-1' }} />);

    await waitFor(() => {
      expect(getCartSpy).toHaveBeenCalledTimes(1);
    });

    // Abrir el carrito
    fireEvent.click(screen.getByTestId('stub-cart-fab'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Tacos al Pastor')).toBeVisible();

    const callsBeforeConfirm = getCartSpy.mock.calls.length;

    // Intentar confirmar pedido (falla)
    const confirmButton = within(dialog).getByRole('button', { name: /enviar pedido/i });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      const alert = within(dialog).getByRole('alert');
      expect(alert).toHaveTextContent(/no se pudo confirmar el pedido/i);
    });

    // Debe haber llamado a getCart (refreshCart) tras el error
    await waitFor(() => {
      expect(getCartSpy.mock.calls.length).toBeGreaterThan(callsBeforeConfirm);
    });

    // El carrito sigue abierto con el producto visible y el mensaje de error presente
    expect(within(dialog).getByText('Tacos al Pastor')).toBeVisible();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/no se pudo confirmar el pedido/i);

    unmount();
  });

  test('M2: durante una confirmación lenta (> 5000ms), el intervalo de 5s NO llama a getCart; al terminar y pasar 5000ms, el polling se reanuda', async () => {
    jest.useFakeTimers();

    const getCartSpy = jest.spyOn(PwaApiClient, 'getCart').mockResolvedValue(mockCart);

    let rejectConfirm!: (err: Error) => void;
    const pendingConfirm = new Promise<any>((_resolve, reject) => {
      rejectConfirm = reject;
    });
    jest.spyOn(PwaApiClient, 'confirmOrder').mockReturnValue(pendingConfirm);

    const { unmount } = render(<ClientMenuPage params={{ tenantId: 't-1', tableId: 'tb-1' }} />);

    // Resolver efectos iniciales (fetchMenu, refreshCart, refreshOrders)
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(getCartSpy).toHaveBeenCalledTimes(1);

    // Abrir el carrito e iniciar la confirmación lenta
    fireEvent.click(screen.getByTestId('stub-cart-fab'));
    const dialog = screen.getByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', { name: /enviar pedido/i });
    fireEvent.click(confirmButton);

    const callsAtConfirmStart = getCartSpy.mock.calls.length;

    // Avanzar más de 5000ms mientras la confirmación sigue pendiente
    await act(async () => {
      jest.advanceTimersByTime(11000);
      await Promise.resolve();
    });

    // El polling no debe haber llamado a getCart durante la confirmación en curso
    expect(getCartSpy).toHaveBeenCalledTimes(callsAtConfirmStart);

    // Finalizar la confirmación (con error)
    await act(async () => {
      rejectConfirm(new Error('Fallo temporal de red'));
      await Promise.resolve();
      await Promise.resolve();
    });

    const callsAfterConfirmSettled = getCartSpy.mock.calls.length;
    expect(callsAfterConfirmSettled).toBeGreaterThan(callsAtConfirmStart);

    // Avanzar otros 5000ms tras terminar la confirmación: el polling debe reanudarse
    await act(async () => {
      jest.advanceTimersByTime(5000);
      await Promise.resolve();
    });

    expect(getCartSpy).toHaveBeenCalledTimes(callsAfterConfirmSettled + 1);

    unmount();
  });
});
