import React from 'react';
import '@testing-library/jest-dom';
import { render, act } from '@testing-library/react';
import { OrderDTO } from '@packages/shared-types';
import { OrderConfirmationCard } from '../src/components/cart/OrderConfirmationCard';
import { PwaApiClient } from '../src/lib/api';

describe('estado-pedido-lento: polling estable de OrderConfirmationCard ante re-renders', () => {
  const baseOrder: OrderDTO = {
    id: 'ord-poll-stable-1',
    tenantId: 'tenant-1',
    sessionId: 'sess-1',
    tableId: 'tb-1',
    status: 'PLACED',
    total: 32000,
    items: [],
    createdAt: '2026-01-01T12:00:00.000Z',
  };

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('no reinicia el temporizador de polling cuando cambia la referencia de onOrderUpdate', async () => {
    const updatedOrder: OrderDTO = {
      ...baseOrder,
      status: 'IN_KITCHEN',
    };
    const getOrderSpy = jest
      .spyOn(PwaApiClient, 'getOrder')
      .mockResolvedValue(updatedOrder);

    const onOrderUpdateInitial = jest.fn();
    const onOrderUpdateNext = jest.fn();

    const { rerender } = render(
      <OrderConfirmationCard
        order={baseOrder}
        pollIntervalMs={5000}
        onOrderUpdate={onOrderUpdateInitial}
      />
    );

    await act(async () => {
      jest.advanceTimersByTime(4000);
    });

    rerender(
      <OrderConfirmationCard
        order={baseOrder}
        pollIntervalMs={5000}
        onOrderUpdate={onOrderUpdateNext}
      />
    );

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });

    expect(getOrderSpy).toHaveBeenCalledTimes(1);
    expect(getOrderSpy).toHaveBeenCalledWith(baseOrder.id);
  });

  test('al resolver el polling llama a la función onOrderUpdate más reciente y no a la anterior', async () => {
    const updatedOrder: OrderDTO = {
      ...baseOrder,
      status: 'IN_KITCHEN',
    };
    jest.spyOn(PwaApiClient, 'getOrder').mockResolvedValue(updatedOrder);

    const onOrderUpdateInitial = jest.fn();
    const onOrderUpdateNext = jest.fn();

    const { rerender } = render(
      <OrderConfirmationCard
        order={baseOrder}
        pollIntervalMs={5000}
        onOrderUpdate={onOrderUpdateInitial}
      />
    );

    await act(async () => {
      jest.advanceTimersByTime(4000);
    });

    rerender(
      <OrderConfirmationCard
        order={baseOrder}
        pollIntervalMs={5000}
        onOrderUpdate={onOrderUpdateNext}
      />
    );

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });

    expect(onOrderUpdateNext).toHaveBeenCalledTimes(1);
    expect(onOrderUpdateNext).toHaveBeenCalledWith(updatedOrder);
    expect(onOrderUpdateInitial).not.toHaveBeenCalled();
  });
});
