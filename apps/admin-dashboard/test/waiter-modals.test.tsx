import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TerminalMeseroPage from '../src/app/(terminal)/terminal-mesero/page';
import { ApiClient } from '../src/lib/api';
import { resetWaiterCartSyncState } from '../src/lib/api/waiter';

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
  usePathname: () => '/terminal-mesero',
}));

jest.mock('../src/lib/realtime', () => ({
  connectOrdersSocket: () => ({
    on: jest.fn(),
    off: jest.fn(),
    disconnect: jest.fn(),
  }),
}));

interface MockCartLine {
  cartItemId: string;
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  notes?: string;
  modifiers: any[];
  addedBy?: string;
}

interface CapturedRequest {
  url: string;
  method: string;
  body: any;
}

interface MockServerOptions {
  activeSessions?: Array<{ sessionId: string; tableId: string; status: string }>;
  initialCartBySession?: Record<string, MockCartLine[]>;
  confirmFailuresRemaining?: number;
  confirmGate?: Promise<void>;
}

function createMockServer(options: MockServerOptions = {}) {
  const captured: CapturedRequest[] = [];
  const cartsBySession: Record<string, MockCartLine[]> = {};
  for (const [sid, items] of Object.entries(options.initialCartBySession || {})) {
    cartsBySession[sid] = items.map((i) => ({ ...i }));
  }

  const confirmedCarts: MockCartLine[][] = [];
  let confirmFailuresRemaining = options.confirmFailuresRemaining ?? 0;
  let itemSeq = 1;

  const zones = [
    { id: 'zone-terraza', name: 'Terraza', sortOrder: 1, active: true, staffIds: ['u-waiter-1'] },
  ];

  const tables = [
    { tableId: 'tbl-1', label: '1', capacity: 4, zoneId: 'zone-terraza', status: 'AVAILABLE' },
    { tableId: 'tbl-2', label: '2', capacity: 2, zoneId: 'zone-terraza', status: 'AVAILABLE' },
  ];

  const activeSessions = options.activeSessions ?? [
    { sessionId: 'sess-1', tableId: 'tbl-1', status: 'active' },
  ];

  const categories = [
    { id: 'cat-1', name: 'Platos Fuertes', sortOrder: 1 },
    { id: 'cat-2', name: 'Bebidas', sortOrder: 2 },
  ];

  const products = [
    {
      id: 'prod-1',
      name: 'Hamburguesa Clásica',
      description: 'Carne de res 180g',
      price: 25000,
      isAvailable: true,
      categoryId: 'cat-1',
      category: { id: 'cat-1', name: 'Platos Fuertes' },
    },
    {
      id: 'prod-2',
      name: 'Limonada de Coco',
      description: 'Natural',
      price: 10000,
      isAvailable: true,
      categoryId: 'cat-2',
      category: { id: 'cat-2', name: 'Bebidas' },
    },
  ];

  const jsonRes = (data: any, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => data,
  });

  const getSessionFromUrlOrBody = (urlStr: string, body: any): string => {
    try {
      const parsed = new URL(urlStr, 'http://localhost:4000');
      const q = parsed.searchParams.get('sessionId');
      if (q) return q;
    } catch {
      // ignore
    }
    return body?.sessionId || 'sess-1';
  };

  global.fetch = jest.fn(async (url: any, opts: any = {}) => {
    const urlStr = url.toString();
    const method = (opts?.method || 'GET').toUpperCase();
    let body: any = null;
    if (opts?.body) {
      try {
        body = JSON.parse(opts.body);
      } catch {
        body = opts.body;
      }
    }

    captured.push({ url: urlStr, method, body });

    if (urlStr.includes('/v1/tables')) return jsonRes(tables);
    if (urlStr.includes('/v1/zones')) return jsonRes(zones);
    if (urlStr.includes('/v1/tenant/settings')) {
      return jsonRes({ operatingMode: 'hybrid', estimatedPrepMinutes: 18 });
    }
    if (urlStr.includes('/v1/sessions?status=active')) return jsonRes(activeSessions);
    if (urlStr.includes('/v1/service-calls')) return jsonRes([]);
    if (urlStr.includes('/v1/orders')) return jsonRes([]);

    if (urlStr.includes('/v1/graphql') && method === 'POST') {
      return jsonRes({ data: { categories, products } });
    }

    if (urlStr.includes('/v1/sessions/staff-open') && method === 'POST') {
      return jsonRes({
        session: {
          sessionId: 'sess-staff-new',
          tableId: body?.tableId,
          status: 'active',
        },
      });
    }

    if (urlStr.includes('/v1/cart/items') && method === 'POST') {
      const sid = getSessionFromUrlOrBody(urlStr, body);
      const list = (cartsBySession[sid] = cartsBySession[sid] || []);
      const normalizedNote = (body?.notes || '').trim();
      const existing = list.find(
        (i) =>
          i.productId === body?.productId &&
          (i.notes || '').trim() === normalizedNote &&
          (!i.modifiers || i.modifiers.length === 0)
      );
      if (existing) {
        existing.quantity += Number(body?.quantity || 0);
      } else {
        list.push({
          cartItemId: `ci-${itemSeq++}`,
          productId: body?.productId,
          productName: body?.display?.productName || 'Producto',
          unitPrice: body?.display?.unitPrice || 0,
          quantity: Number(body?.quantity || 0),
          notes: normalizedNote || undefined,
          modifiers: body?.modifiers || [],
          addedBy: body?.addedBy,
        });
      }
      return jsonRes({ tenantId: 't-1', sessionId: sid, items: list }, 201);
    }

    if (urlStr.includes('/v1/cart/items/') && method === 'PATCH') {
      const sid = getSessionFromUrlOrBody(urlStr, body);
      const cartItemId = urlStr.split('/v1/cart/items/')[1].split('?')[0];
      const list = (cartsBySession[sid] = cartsBySession[sid] || []);
      const item = list.find((i) => i.cartItemId === decodeURIComponent(cartItemId));
      if (!item) {
        return jsonRes({ message: 'Item no encontrado' }, 404);
      }
      item.quantity = Number(body?.quantity);
      return jsonRes({ tenantId: 't-1', sessionId: sid, items: list }, 200);
    }

    if (urlStr.includes('/v1/cart/items/') && method === 'DELETE') {
      const sid = getSessionFromUrlOrBody(urlStr, body);
      const cartItemId = urlStr.split('/v1/cart/items/')[1].split('?')[0];
      const list = (cartsBySession[sid] = cartsBySession[sid] || []);
      cartsBySession[sid] = list.filter((i) => i.cartItemId !== decodeURIComponent(cartItemId));
      return jsonRes({ tenantId: 't-1', sessionId: sid, items: cartsBySession[sid] }, 200);
    }

    if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
      if (options.confirmGate) {
        await options.confirmGate;
      }
      if (confirmFailuresRemaining > 0) {
        confirmFailuresRemaining -= 1;
        return jsonRes({ message: 'Error temporal al confirmar comanda' }, 500);
      }
      const sid = getSessionFromUrlOrBody(urlStr, body);
      confirmedCarts.push((cartsBySession[sid] || []).map((i) => ({ ...i })));
      cartsBySession[sid] = [];
      return jsonRes({ order: { id: 'ord-1', status: 'PLACED', tableId: body?.tableId } }, 201);
    }

    if (urlStr.includes('/v1/cart') && method === 'GET') {
      const sid = getSessionFromUrlOrBody(urlStr, body);
      return jsonRes({ tenantId: 't-1', sessionId: sid, items: cartsBySession[sid] || [] }, 200);
    }

    return jsonRes({});
  }) as any;

  return { captured, cartsBySession, confirmedCarts };
}

describe('Test E: Modales de terminal-mesero migrados a Bento Modal', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      'resto_user',
      JSON.stringify({
        id: 'u-waiter-1',
        email: 'mesero@resto.com',
        displayName: 'Carlos Mesero',
        role: 'WAITER',
      })
    );
    ApiClient.token = 'valid-token';
    resetWaiterCartSyncState();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('E1 (toma de comanda): Escape ejecuta el mismo flujo de cierre/descarte que ✕, cierra el modal y devuelve el foco al disparador', async () => {
    const server = createMockServer({
      activeSessions: [{ sessionId: 'sess-e1', tableId: 'tbl-1', status: 'active' }],
      confirmFailuresRemaining: 1,
      initialCartBySession: {
        'sess-e1': [
          {
            cartItemId: 'ci-guest-e1',
            productId: 'prod-1',
            productName: 'Hamburguesa Clásica',
            unitPrice: 25000,
            quantity: 2,
            modifiers: [],
          },
        ],
      },
    });

    render(<TerminalMeseroPage />);

    const triggerBtn = await screen.findByRole('button', { name: /Tomar Pedido/i });
    triggerBtn.focus();
    expect(document.activeElement).toBe(triggerBtn);
    fireEvent.click(triggerBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const addButtons = screen.getAllByRole('button', { name: /\+ Agregar/i });
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);
    fireEvent.click(screen.getByRole('button', { name: /Enviar a Cocina/i }));

    await waitFor(() => {
      expect(screen.getByText(/Error temporal al confirmar comanda/i)).toBeInTheDocument();
    });

    fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(document.activeElement).toBe(triggerBtn);
    });

    await waitFor(() => {
      expect(server.cartsBySession['sess-e1']).toHaveLength(1);
    });
    expect(server.cartsBySession['sess-e1'][0]).toMatchObject({
      cartItemId: 'ci-guest-e1',
      productId: 'prod-1',
      quantity: 2,
    });
    expect(
      server.captured.some(
        (r) =>
          r.url.includes('/v1/cart/items/') &&
          r.url.includes('sessionId=sess-e1') &&
          r.method === 'DELETE'
      )
    ).toBe(true);
  });

  test('E2 (cambio de mesa): Escape cierra el modal y devuelve el foco al disparador', async () => {
    createMockServer({
      activeSessions: [{ sessionId: 'sess-e2', tableId: 'tbl-1', status: 'active' }],
    });

    render(<TerminalMeseroPage />);

    const moveTrigger = await screen.findByRole('button', { name: /^Cambiar$/i });
    moveTrigger.focus();
    expect(document.activeElement).toBe(moveTrigger);
    fireEvent.click(moveTrigger);

    const dialog = await screen.findByRole('dialog');
    expect(screen.getByText(/Cambiar Mesa 1/i)).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(document.activeElement).toBe(moveTrigger);
    });
  });

  test('E3 (toma de comanda): mientras isSubmittingOrder es true, Escape no cierra el modal', async () => {
    let releaseConfirm!: () => void;
    const confirmGate = new Promise<void>((resolve) => {
      releaseConfirm = resolve;
    });

    const server = createMockServer({
      activeSessions: [{ sessionId: 'sess-e3', tableId: 'tbl-1', status: 'active' }],
      confirmGate,
    });

    const { unmount } = render(<TerminalMeseroPage />);

    const triggerBtn = await screen.findByRole('button', { name: /Tomar Pedido/i });
    fireEvent.click(triggerBtn);

    const dialog = await screen.findByRole('dialog');
    const addButtons = screen.getAllByRole('button', { name: /\+ Agregar/i });
    fireEvent.click(addButtons[0]);
    fireEvent.click(screen.getByRole('button', { name: /Enviar a Cocina/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Enviando comanda/i })).toBeDisabled();
    });

    fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Comanda actual \(1\)/i)).toBeInTheDocument();
    expect(server.captured.some((r) => r.method === 'DELETE')).toBe(false);

    releaseConfirm();

    await waitFor(() => {
      expect(screen.getByText(/Comanda enviada a cocina para Mesa 1/i)).toBeInTheDocument();
    });
    expect(server.confirmedCarts).toHaveLength(1);
    unmount();
  });

  test('E4 (toma de comanda): click fuera (backdrop) con items en el carrito no cierra el modal ni limpia/descarta el carrito', async () => {
    const server = createMockServer({
      activeSessions: [{ sessionId: 'sess-e4', tableId: 'tbl-1', status: 'active' }],
    });

    render(<TerminalMeseroPage />);

    const triggerBtn = await screen.findByRole('button', { name: /Tomar Pedido/i });
    fireEvent.click(triggerBtn);

    await screen.findByRole('dialog');
    const addButtons = screen.getAllByRole('button', { name: /\+ Agregar/i });
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);

    expect(screen.getByText(/Comanda actual \(2\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('modal-backdrop'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Comanda actual \(2\)/i)).toBeInTheDocument();
    expect(
      server.captured.some(
        (r) => r.url.includes('/v1/cart') && (r.method === 'GET' || r.method === 'DELETE')
      )
    ).toBe(false);
  });

  test('E5 (cambio de mesa): click fuera (backdrop) no cierra el modal', async () => {
    createMockServer({
      activeSessions: [{ sessionId: 'sess-e5', tableId: 'tbl-1', status: 'active' }],
    });

    render(<TerminalMeseroPage />);

    const moveTrigger = await screen.findByRole('button', { name: /^Cambiar$/i });
    fireEvent.click(moveTrigger);

    await screen.findByRole('dialog');
    expect(screen.getByText(/Cambiar Mesa 1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('modal-backdrop'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Cambiar Mesa 1/i)).toBeInTheDocument();
  });
});
