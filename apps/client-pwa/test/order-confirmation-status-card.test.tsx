import React from 'react';
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import { OrderConfirmationCard } from '../src/components/cart/OrderConfirmationCard';
import type { OrderDTO } from '@packages/shared-types';

const baseOrder: OrderDTO = {
  id: 'ord-status-1',
  tenantId: 'tenant-1',
  sessionId: 'sess-1',
  tableId: 'table-1',
  status: 'PLACED',
  total: 25000,
  items: [],
  createdAt: new Date().toISOString(),
};

describe('OrderConfirmationCard StatusCard migration', () => {
  test('renderiza StatusCard con data-status="available" cuando el pedido está READY', () => {
    const { container } = render(
      <OrderConfirmationCard order={{ ...baseOrder, status: 'READY' }} />
    );
    const card = container.querySelector('[data-component="status-card"]');
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute('data-status', 'available');
  });

  test('renderiza StatusCard con data-status="available" cuando el pedido fue pagado vía checkout', () => {
    const { container } = render(
      <OrderConfirmationCard
        order={{ ...baseOrder, status: 'CANCELLED', cancelReason: 'checkout' }}
      />
    );
    const card = container.querySelector('[data-component="status-card"]');
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute('data-status', 'available');
  });

  test('renderiza StatusCard con data-status="occupied" cuando el pedido fue cancelado (error)', () => {
    const { container } = render(
      <OrderConfirmationCard order={{ ...baseOrder, status: 'CANCELLED' }} />
    );
    const card = container.querySelector('[data-component="status-card"]');
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute('data-status', 'occupied');
  });

  test('renderiza StatusCard con data-status="reserved" en IN_KITCHEN y "neutral" en PLACED', () => {
    const { container, rerender } = render(
      <OrderConfirmationCard order={{ ...baseOrder, status: 'IN_KITCHEN' }} />
    );
    expect(container.querySelector('[data-component="status-card"]')).toHaveAttribute(
      'data-status',
      'reserved'
    );

    rerender(<OrderConfirmationCard order={{ ...baseOrder, status: 'PLACED' }} />);
    expect(container.querySelector('[data-component="status-card"]')).toHaveAttribute(
      'data-status',
      'neutral'
    );
  });
});
