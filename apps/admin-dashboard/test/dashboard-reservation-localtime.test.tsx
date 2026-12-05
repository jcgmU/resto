import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import DashboardPage from '../src/app/(panel)/dashboard/page';
import { ApiClient } from '../src/lib/api';

function makeJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ sub: 'u-1', tenantId: 't-1', role })).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('DashboardPage — Creación de reserva en hora local (Test E)', () => {
  const originalRequest = ApiClient.request;

  beforeEach(() => {
    ApiClient.token = makeJwt('ADMIN');
    jest.useFakeTimers({
      doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'clearImmediate', 'nextTick'],
    });
    jest.setSystemTime(new Date(2026, 5, 15, 19, 30, 0, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
    ApiClient.request = originalRequest;
  });

  test('Test E: a las 19:30 locales, reservar a las 20:00 envía el instante local de las 20:00 de hoy y lo muestra hoy en Reservas del Día', async () => {
    const expectedReservedFor = new Date(2026, 5, 15, 20, 0, 0, 0).toISOString();
    const expectedTimeText = new Date(2026, 5, 15, 20, 0, 0, 0).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    let postedBody: Record<string, any> | null = null;
    const storedReservations: Array<Record<string, any>> = [];

    ApiClient.request = jest.fn(async (endpoint: string, opts?: any) => {
      if (endpoint === '/v1/tables') {
        return [
          {
            tableId: 'tbl-1',
            label: '1',
            capacity: 4,
            zoneId: 'z-1',
            status: 'AVAILABLE',
            lifecycle: 'active',
          },
        ];
      }
      if (endpoint === '/v1/zones') {
        return [{ id: 'z-1', name: 'Salón Principal', sortOrder: 1 }];
      }
      if (endpoint === '/v1/reservations' && opts?.method === 'POST') {
        postedBody = JSON.parse(opts.body);
        const created = {
          id: 'res-1',
          tableId: postedBody!.tableId,
          customerName: postedBody!.customerName,
          phone: postedBody!.phone,
          partySize: postedBody!.partySize,
          reservedFor: postedBody!.reservedFor,
          notes: postedBody!.notes,
          status: 'active',
        };
        storedReservations.push(created);
        return created;
      }
      if (endpoint.startsWith('/v1/reservations')) {
        return [...storedReservations];
      }
      if (endpoint.includes('/v1/sessions')) return [];
      if (endpoint === '/v1/tenant/settings') {
        return { operatingMode: 'hybrid', estimatedPrepMinutes: 18 };
      }
      if (endpoint.includes('/v1/orders')) return [];
      if (endpoint.includes('/v1/service-calls')) return [];
      if (endpoint.includes('/v1/identity/users')) return [];
      return [];
    });

    render(<DashboardPage />);

    const newResBtn = await screen.findByRole('button', { name: /\+ Nueva Reserva/i });
    fireEvent.click(newResBtn);

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Nombre del Cliente/i), {
      target: { value: 'Carolina Gómez' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Teléfono/i), {
      target: { value: '310 123 4567' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Hora de Llegada/i), {
      target: { value: '20:00' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar Reserva/i }));

    await waitFor(() => {
      expect(postedBody).not.toBeNull();
    });

    expect(postedBody?.reservedFor).toBe(expectedReservedFor);

    const reservationsSection = screen.getByRole('region', { name: /Reservas del día/i });
    await waitFor(() => {
      expect(within(reservationsSection).getByText('Carolina Gómez')).toBeInTheDocument();
    });
    expect(within(reservationsSection).getByText(new RegExp(expectedTimeText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))).toBeInTheDocument();
  });
});
