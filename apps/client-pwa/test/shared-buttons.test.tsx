import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { OrderDTO } from '@packages/shared-types';
import { CartSummaryBar } from '../src/components/cart/CartSummaryBar';
import { QuantityStepper } from '../src/components/cart/QuantityStepper';
import { CartFab } from '../src/components/cart/CartFab';
import { OrderConfirmationCard } from '../src/components/cart/OrderConfirmationCard';

const baseOrder: OrderDTO = {
  id: 'ord-btn-1',
  tenantId: 'tenant-1',
  sessionId: 'sess-1',
  tableId: 'table-1',
  status: 'PLACED',
  total: 25000,
  items: [],
  createdAt: new Date().toISOString(),
};

describe('U2 (H1 & H2): Botones compartidos del carrito y confirmación', () => {
  test('H1: las acciones del carrito usan botones compartidos y siguen respondiendo', () => {
    const add = jest.fn();
    const confirm = jest.fn();
    render(
      <>
        <QuantityStepper quantity={1} productName="Sopa" onIncrease={add} />
        <CartSummaryBar total={50} onConfirm={confirm} />
        <CartFab />
      </>
    );

    const increase = screen.getByRole('button', { name: /aumentar cantidad/i });
    const submit = screen.getByRole('button', { name: /enviar pedido/i });
    const cart = screen.getByRole('button', { name: /carrito/i });

    for (const button of [increase, submit]) {
      expect(button).toHaveAttribute('data-component', 'button');
    }
    expect(cart).toHaveAttribute('data-variant', 'primary');

    fireEvent.click(increase);
    fireEvent.click(submit);
    expect(add).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  test('H2: OrderConfirmationCard usa Button compartido en "Agregar otro pedido" y preserva aviso de demora', () => {
    const onAddAnotherOrder = jest.fn();
    render(
      <OrderConfirmationCard
        order={{ ...baseOrder, delayMinutes: 15 }}
        onAddAnotherOrder={onAddAnotherOrder}
      />
    );

    const addAnotherBtn = screen.getByTestId('add-another-order-btn');
    expect(addAnotherBtn).toHaveAttribute('data-component', 'button');
    expect(screen.getByTestId('order-delay-notice')).toHaveTextContent('+15 min');

    fireEvent.click(addAnotherBtn);
    expect(onAddAnotherOrder).toHaveBeenCalledTimes(1);
  });
});
