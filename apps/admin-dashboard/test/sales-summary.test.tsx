import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { formatCOP } from '@packages/shared-types';
import { SalesSummary } from '../src/components/SalesSummary';
import { ApiClient } from '../src/lib/api';

function makeJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'u-1', tenantId: 't-1', role })
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('Test G: SalesSummary (/v1/reports/sales/today)', () => {
  const originalRequest = ApiClient.request;
  const originalToken = ApiClient.token;

  beforeEach(() => {
    localStorage.clear();
    ApiClient.token = makeJwt('ADMIN');
  });

  afterEach(() => {
    ApiClient.request = originalRequest;
    ApiClient.token = originalToken;
    localStorage.clear();
    jest.restoreAllMocks();
  });

  test('con rol ADMIN muestra Ventas del Día y Ticket Promedio formateados y solicita /v1/reports/sales/today sin tz', async () => {
    const requestMock = jest.fn(async () => ({
      total: '10000.00',
      tickets: 1,
      averageTicket: '10000.00',
    }));
    ApiClient.request = requestMock;

    render(<SalesSummary />);

    expect(await screen.findByText('Ventas del Día')).toBeInTheDocument();
    expect(screen.getByText('Ticket Promedio')).toBeInTheDocument();

    const formatted = formatCOP('10000.00');
    const totalCard = screen.getByText('Ventas del Día').closest('[data-component="status-card"]');
    const avgCard = screen.getByText('Ticket Promedio').closest('[data-component="status-card"]');
    expect(totalCard).not.toBeNull();
    expect(avgCard).not.toBeNull();
    expect(totalCard).toHaveAttribute('data-status', 'neutral');
    expect(avgCard).toHaveAttribute('data-status', 'neutral');
    expect(totalCard?.textContent).toContain(formatted);
    expect(avgCard?.textContent).toContain(formatted);

    expect(requestMock).toHaveBeenCalledWith('/v1/reports/sales/today');
    const calledUrl = (requestMock.mock.calls[0] as unknown as [string])[0];
    expect(calledUrl).toBe('/v1/reports/sales/today');
    expect(calledUrl).not.toContain('tz');
  });

  test('con tickets: 0 muestra "Sin ventas hoy"', async () => {
    ApiClient.request = jest.fn(async () => ({
      total: '0.00',
      tickets: 0,
      averageTicket: '0.00',
    }));

    render(<SalesSummary />);

    expect(await screen.findByText('Sin ventas hoy')).toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  test('ante error muestra "Reintentar" y al hacer click dispara una nueva petición', async () => {
    const requestMock = jest
      .fn()
      .mockRejectedValueOnce(new Error('No disponible'))
      .mockResolvedValueOnce({
        total: '25000.00',
        tickets: 2,
        averageTicket: '12500.00',
      });
    ApiClient.request = requestMock;

    render(<SalesSummary />);

    const retryButton = await screen.findByRole('button', { name: /reintentar/i });
    expect(retryButton).toBeInTheDocument();
    expect(requestMock).toHaveBeenCalledTimes(1);

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Ventas del Día')).toBeInTheDocument();
    const totalCard = screen.getByText('Ventas del Día').closest('[data-component="status-card"]');
    const avgCard = screen.getByText('Ticket Promedio').closest('[data-component="status-card"]');
    expect(totalCard).toHaveAttribute('data-status', 'neutral');
    expect(avgCard).toHaveAttribute('data-status', 'neutral');
    expect(totalCard?.textContent).toContain(formatCOP('25000.00'));
    expect(avgCard?.textContent).toContain(formatCOP('12500.00'));
  });

  test('con rol WAITER no renderiza nada y no realiza peticiones a la API', async () => {
    ApiClient.token = makeJwt('WAITER');
    const requestMock = jest.fn(async () => ({
      total: '10000.00',
      tickets: 1,
      averageTicket: '10000.00',
    }));
    ApiClient.request = requestMock;

    const { container } = render(<SalesSummary />);

    await waitFor(() => {
      expect(requestMock).not.toHaveBeenCalled();
    });
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('Ventas del Día')).not.toBeInTheDocument();
  });

  test('respuestas fuera de orden: si la primera resuelve después de la segunda, se muestra la segunda', async () => {
    let resolveFirst!: (value: unknown) => void;
    let resolveSecond!: (value: unknown) => void;
    const firstPromise = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const secondPromise = new Promise((resolve) => {
      resolveSecond = resolve;
    });

    const requestMock = jest
      .fn()
      .mockReturnValueOnce(firstPromise)
      .mockReturnValueOnce(secondPromise);
    ApiClient.request = requestMock;

    render(<SalesSummary />);

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledTimes(1);
    });

    // Trigger second request via visibilitychange while first is still pending
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    });
    fireEvent(document, new Event('visibilitychange'));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledTimes(2);
    });

    // Resolve second request first
    await act(async () => {
      resolveSecond({
        total: '50000.00',
        tickets: 2,
        averageTicket: '25000.00',
      });
    });

    expect(await screen.findByText('Ventas del Día')).toBeInTheDocument();
    const totalCard = screen.getByText('Ventas del Día').closest('[data-component="status-card"]');
    const avgCard = screen.getByText('Ticket Promedio').closest('[data-component="status-card"]');
    expect(totalCard).toHaveAttribute('data-status', 'neutral');
    expect(avgCard).toHaveAttribute('data-status', 'neutral');
    expect(totalCard?.textContent).toContain(formatCOP('50000.00'));
    expect(avgCard?.textContent).toContain(formatCOP('25000.00'));

    // Now resolve stale first request
    await act(async () => {
      resolveFirst({
        total: '10000.00',
        tickets: 1,
        averageTicket: '10000.00',
      });
    });

    // Second response must still be displayed
    expect(totalCard?.textContent).toContain(formatCOP('50000.00'));
    expect(avgCard?.textContent).toContain(formatCOP('25000.00'));
    expect(totalCard?.textContent).not.toContain(formatCOP('10000.00'));
  });
});
