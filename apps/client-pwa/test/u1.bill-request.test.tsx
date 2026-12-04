import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ClientMenuPage from '../src/app/t/[tenantId]/[tableId]/menu/page';
import { PwaApiClient } from '../src/lib/api';
import { FeatureFlagProviderRoot, StaticFeatureFlagProvider } from '@packages/ui-components';

describe('U1: Pedir la cuenta sin llamada duplicada a /v1/service-calls y con preferencia de pago en bill-request', () => {
  const provider = new StaticFeatureFlagProvider({ payments: true });
  const originalFetch = global.fetch;

  beforeEach(() => {
    sessionStorage.clear();
    PwaApiClient.guestToken = 'guest-token-u1';
    PwaApiClient.session = {
      sessionId: 'sess-u1-1',
      tenantId: 'tenant-1',
      tableId: 'Mesa 4',
      status: 'active',
    };
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    sessionStorage.clear();
    PwaApiClient.clearAuth();
  });

  function createFetchTracker() {
    const billRequestCalls: Array<{ url: string; method?: string; body: any }> = [];
    const serviceCallCalls: Array<{ url: string; method?: string; body: any }> = [];

    const fetchMock = jest.fn(async (url: any, opts: any = {}) => {
      const urlStr = url.toString();

      if (urlStr.includes('/v1/graphql')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            data: { categories: [], products: [] },
          }),
        };
      }

      if (urlStr.endsWith('/v1/cart')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ cartId: 'c-1', sessionId: 'sess-u1-1', items: [], total: 0 }),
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

      if (urlStr.includes('/v1/tenant/settings')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ operatingMode: 'hybrid' }),
        };
      }

      if (urlStr.includes('/bill-request') && opts?.method === 'POST') {
        billRequestCalls.push({
          url: urlStr,
          method: opts.method,
          body: opts.body ? JSON.parse(opts.body) : undefined,
        });
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            sessionId: 'sess-u1-1',
            tenantId: 'tenant-1',
            tableId: 'Mesa 4',
            status: 'billRequested',
          }),
        };
      }

      if (urlStr.includes('/v1/service-calls')) {
        serviceCallCalls.push({
          url: urlStr,
          method: opts.method,
          body: opts.body ? JSON.parse(opts.body) : undefined,
        });
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ id: 'sc-dup' }),
        };
      }

      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({}) };
    });

    global.fetch = fetchMock as any;
    return { billRequestCalls, serviceCallCalls };
  }

  test('Un toque en "Pedir la cuenta" (Efectivo por defecto) hace 1 llamada a bill-request con note y 0 a /v1/service-calls', async () => {
    const { billRequestCalls, serviceCallCalls } = createFetchTracker();

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <ClientMenuPage params={{ tenantId: 'tenant-1', tableId: 'Mesa 4' }} />
      </FeatureFlagProviderRoot>
    );

    const requestBillBtn = await screen.findByRole('button', { name: /pedir la cuenta/i });
    fireEvent.click(requestBillBtn);

    await waitFor(() => {
      expect(screen.getByText(/cuenta pedida\. un mesero se acercará con la cuenta/i)).toBeInTheDocument();
    });

    expect(billRequestCalls).toHaveLength(1);
    expect(billRequestCalls[0].url).toContain('/v1/sessions/sess-u1-1/bill-request');
    expect(billRequestCalls[0].body).toEqual({ note: 'Preferencia: Efectivo' });
    expect(serviceCallCalls).toHaveLength(0);
  });

  test('Al seleccionar Tarjeta (Datáfono), "Pedir la cuenta" envía note de tarjeta en bill-request y 0 llamadas a /v1/service-calls', async () => {
    const { billRequestCalls, serviceCallCalls } = createFetchTracker();

    render(
      <FeatureFlagProviderRoot provider={provider}>
        <ClientMenuPage params={{ tenantId: 'tenant-1', tableId: 'Mesa 4' }} />
      </FeatureFlagProviderRoot>
    );

    const cardBtn = await screen.findByRole('button', { name: /tarjeta/i });
    fireEvent.click(cardBtn);

    const requestBillBtn = screen.getByRole('button', { name: /pedir la cuenta/i });
    fireEvent.click(requestBillBtn);

    await waitFor(() => {
      expect(screen.getByText(/cuenta pedida\. un mesero se acercará con la cuenta/i)).toBeInTheDocument();
    });

    expect(billRequestCalls).toHaveLength(1);
    expect(billRequestCalls[0].body).toEqual({ note: 'Preferencia: Tarjeta datáfono' });
    expect(serviceCallCalls).toHaveLength(0);
  });

  test('PwaApiClient.requestBill envía { note } solo si viene definida y {} si se omite', async () => {
    const { billRequestCalls } = createFetchTracker();

    await PwaApiClient.requestBill('sess-u1-1', 'Preferencia: Efectivo');
    expect(billRequestCalls[0].body).toEqual({ note: 'Preferencia: Efectivo' });

    await PwaApiClient.requestBill('sess-u1-1');
    expect(billRequestCalls[1].body).toEqual({});
  });
});
