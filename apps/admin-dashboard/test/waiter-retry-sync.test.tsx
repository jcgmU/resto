import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WaiterTerminalPage from '../src/app/(panel)/meseros/page';
import TerminalMeseroPage from '../src/app/(terminal)/terminal-mesero/page';
import { ApiClient } from '../src/lib/api';
import {
  syncAndConfirmWaiterOrder,
  discardPendingWaiterCart,
  resetWaiterCartSyncState,
} from '../src/lib/api/waiter';

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
  usePathname: () => '/meseros',
}));

jest.mock('../src/lib/realtime', () => ({
  connectOrdersSocket: () => ({
    on: jest.fn(),
    off: jest.fn(),
    disconnect: jest.fn(),
  }),
}));

// Typed direct imports from ../src/lib/api/waiter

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
  headers: Record<string, string>;
  body: any;
}

interface MockServerOptions {
  initialCartBySession?: Record<string, MockCartLine[]>;
  staffOpenSessionId?: string;
  confirmFailuresRemaining?: number;
  failItemProductIdsOnce?: string[];
  failCartGet?: boolean;
  failCartDelete?: boolean;
  failCartPatch?: boolean;
}

function createMockServer(options: MockServerOptions = {}) {
  const captured: CapturedRequest[] = [];
  const cartsBySession: Record<string, MockCartLine[]> = {};
  for (const [sid, items] of Object.entries(options.initialCartBySession || {})) {
    cartsBySession[sid] = items.map((i) => ({ ...i }));
  }

  let confirmFailuresRemaining = options.confirmFailuresRemaining ?? 0;
  const failOnceSet = new Set(options.failItemProductIdsOnce || []);
  let itemSeq = 1;

  const zones = [
    { id: 'zone-1', name: 'Terraza', sortOrder: 1, active: true, staffIds: ['u-waiter-1'] },
  ];

  const tables = [
    { tableId: 'tbl-1', label: '1', capacity: 4, zoneId: 'zone-1', status: 'AVAILABLE' },
    { tableId: 'tbl-2', label: '2', capacity: 2, zoneId: 'zone-1', status: 'AVAILABLE' },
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
    return body?.sessionId || 'default-session';
  };

  global.fetch = jest.fn(async (url: any, opts: any = {}) => {
    const urlStr = url.toString();
    const method = (opts?.method || 'GET').toUpperCase();
    const headers = opts?.headers || {};
    let body: any = null;
    if (opts?.body) {
      try {
        body = JSON.parse(opts.body);
      } catch {
        body = opts.body;
      }
    }

    captured.push({ url: urlStr, method, headers, body });

    if (urlStr.includes('/v1/tables')) return jsonRes(tables);
    if (urlStr.includes('/v1/zones')) return jsonRes(zones);
    if (urlStr.includes('/v1/tenant/settings')) {
      return jsonRes({ operatingMode: 'hybrid', estimatedPrepMinutes: 18 });
    }
    if (urlStr.includes('/v1/sessions?status=active')) return jsonRes([]);
    if (urlStr.includes('/v1/reservations')) return jsonRes([]);
    if (urlStr.includes('/v1/service-calls')) return jsonRes([]);
    if (urlStr.includes('/v1/orders')) return jsonRes([]);

    if (urlStr.includes('/v1/graphql') && method === 'POST') {
      return jsonRes({ data: { categories, products } });
    }

    if (urlStr.includes('/v1/sessions/staff-open') && method === 'POST') {
      return jsonRes({
        session: {
          sessionId: options.staffOpenSessionId || 'sess-staff-1',
          tableId: body?.tableId,
          status: 'active',
        },
      });
    }

    if (urlStr.includes('/v1/cart/items') && method === 'POST') {
      if (failOnceSet.has(body?.productId)) {
        failOnceSet.delete(body.productId);
        return jsonRes({ message: `Fallo al agregar ${body.productId}` }, 500);
      }
      const sid = getSessionFromUrlOrBody(urlStr, body);
      const list = (cartsBySession[sid] = cartsBySession[sid] || []);
      const normalizedNote = (body?.notes || '').trim();
      const existing = list.find(
        (i) => i.productId === body?.productId && (i.notes || '').trim() === normalizedNote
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
      if (options.failCartPatch) {
        return jsonRes({ message: 'Error al actualizar carrito' }, 500);
      }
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
      if (options.failCartDelete) {
        return jsonRes({ message: 'Error al eliminar del carrito' }, 500);
      }
      const sid = getSessionFromUrlOrBody(urlStr, body);
      const cartItemId = urlStr.split('/v1/cart/items/')[1].split('?')[0];
      const list = (cartsBySession[sid] = cartsBySession[sid] || []);
      cartsBySession[sid] = list.filter((i) => i.cartItemId !== decodeURIComponent(cartItemId));
      return jsonRes({ tenantId: 't-1', sessionId: sid, items: cartsBySession[sid] }, 200);
    }

    if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
      if (confirmFailuresRemaining > 0) {
        confirmFailuresRemaining -= 1;
        return jsonRes({ message: 'Error temporal al confirmar comanda' }, 500);
      }
      const sid = getSessionFromUrlOrBody(urlStr, body);
      cartsBySession[sid] = [];
      return jsonRes({ order: { id: 'ord-1', status: 'PLACED', tableId: body?.tableId } }, 201);
    }

    if (urlStr.includes('/v1/cart') && method === 'GET') {
      if (options.failCartGet) {
        return jsonRes({ message: 'Error al leer carrito' }, 500);
      }
      const sid = getSessionFromUrlOrBody(urlStr, body);
      return jsonRes({ tenantId: 't-1', sessionId: sid, items: cartsBySession[sid] || [] }, 200);
    }

    return jsonRes({});
  }) as any;

  return { captured, cartsBySession };
}

describe('U4: Pantallas de mesero y helper — reintentar sin duplicar ni pisar comensal', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-waiter-1', displayName: 'Carlos Mesero', email: 'mesero@resto.com', role: 'WAITER' })
    );
    ApiClient.token = 'valid-token';
    if (typeof resetWaiterCartSyncState === 'function') {
      resetWaiterCartSyncState();
    }
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('W1a (meseros/page.tsx): si falla confirmacion y reintenta, cada producto se envia por POST una sola vez', async () => {
    const server = createMockServer({
      staffOpenSessionId: 'sess-m1',
      confirmFailuresRemaining: 1,
    });

    render(<WaiterTerminalPage />);

    await waitFor(() => expect(screen.getByTestId('table-card-tbl-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('table-card-tbl-1'));

    await waitFor(() => expect(screen.getByTestId('step-2-menu')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('item-note-input-prod-1'), {
      target: { value: 'sin cebolla' },
    });
    fireEvent.click(screen.getByTestId('btn-add-product-prod-1'));
    fireEvent.click(screen.getByTestId('btn-add-product-prod-2'));

    fireEvent.click(screen.getByText(/Revisar Pedido/i));
    await waitFor(() => expect(screen.getByTestId('step-3-review')).toBeInTheDocument());

    // Primer intento: falla confirm
    fireEvent.click(screen.getByTestId('btn-send-to-kitchen'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Error temporal al confirmar comanda/i);
    });

    // Reintento: confirma con exito
    fireEvent.click(screen.getByTestId('btn-send-to-kitchen'));
    await waitFor(() => {
      expect(screen.getByTestId('order-success-feedback')).toBeInTheDocument();
    });

    const addItemPosts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST'
    );
    const confirmPosts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/confirm') && r.method === 'POST'
    );

    expect(confirmPosts).toHaveLength(2);
    expect(confirmPosts[0].body.sessionId).toBe('sess-m1');
    expect(addItemPosts.filter((r) => r.body.productId === 'prod-1')).toHaveLength(1);
    expect(addItemPosts.filter((r) => r.body.productId === 'prod-2')).toHaveLength(1);
    expect(addItemPosts[0].body.sessionId).toBe('sess-m1');
  });

  test('W1b (terminal-mesero/page.tsx): si falla confirmacion y reintenta, cada producto se envia por POST una sola vez', async () => {
    const server = createMockServer({
      staffOpenSessionId: 'sess-tm1',
      confirmFailuresRemaining: 1,
    });

    render(<TerminalMeseroPage />);

    const openBtns = await screen.findAllByRole('button', { name: /Abrir y Pedir/i });
    fireEvent.click(openBtns[0]);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    const addButtons = screen.getAllByRole('button', { name: /\+ Agregar/i });
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);

    const sendBtn = screen.getByRole('button', { name: /Enviar a Cocina/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByText(/Error temporal al confirmar comanda/i)).toBeInTheDocument();
    });

    // Reintento
    fireEvent.click(screen.getByRole('button', { name: /Enviar a Cocina/i }));

    await waitFor(() => {
      expect(screen.getByText(/Comanda enviada a cocina para Mesa 1/i)).toBeInTheDocument();
    });

    const addItemPosts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST'
    );
    const confirmPosts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/confirm') && r.method === 'POST'
    );

    expect(confirmPosts).toHaveLength(2);
    expect(confirmPosts[0].body.sessionId).toBe('sess-tm1');
    expect(addItemPosts.filter((r) => r.body.productId === 'prod-1')).toHaveLength(1);
    expect(addItemPosts.filter((r) => r.body.productId === 'prod-2')).toHaveLength(1);
    expect(addItemPosts[0].body.sessionId).toBe('sess-tm1');
  });

  test('W2 (helper): si falla el 2o producto al enviarlo, el reintento NO repite el 1o, envia solo el 2o, confirma y luego olvida la sesion', async () => {
    expect(typeof syncAndConfirmWaiterOrder).toBe('function');

    const server = createMockServer({
      failItemProductIdsOnce: ['prod-2'],
    });

    const items = [
      { productId: 'prod-1', quantity: 2, notes: '  sin sal  ', productName: 'Hamburguesa', unitPrice: 25000 },
      { productId: 'prod-2', quantity: 1, productName: 'Limonada', unitPrice: 10000 },
    ];

    // Primer intento: prod-1 se envia y se registra; prod-2 falla -> rechaza
    await expect(
      syncAndConfirmWaiterOrder('sess-w2', items, { tableId: 'tbl-1' })
    ).rejects.toThrow();

    expect(
      server.captured.filter((r) => r.url.includes('/v1/cart/confirm') && r.method === 'POST')
    ).toHaveLength(0);

    // Reintento: NO debe repetir prod-1, envia solo prod-2 y confirma
    await expect(
      syncAndConfirmWaiterOrder('sess-w2', items, { tableId: 'tbl-1' })
    ).resolves.toBeDefined();

    const prod1Posts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST' && r.body.productId === 'prod-1'
    );
    const prod2Posts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST' && r.body.productId === 'prod-2'
    );
    const confirmPosts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/confirm') && r.method === 'POST'
    );

    expect(prod1Posts).toHaveLength(1);
    expect(prod1Posts[0].body.notes).toBe('sin sal');
    expect(prod2Posts).toHaveLength(2);
    expect(confirmPosts).toHaveLength(1);

    // Tras confirmar con exito, debe olvidar lo enviado para sess-w2: un nuevo pedido vuelve a enviar prod-1
    await syncAndConfirmWaiterOrder(
      'sess-w2',
      [{ productId: 'prod-1', quantity: 1, notes: 'sin sal', productName: 'Hamburguesa', unitPrice: 25000 }],
      { tableId: 'tbl-1' }
    );
    const prod1PostsAfterNewOrder = server.captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST' && r.body.productId === 'prod-1'
    );
    expect(prod1PostsAfterNewOrder).toHaveLength(2);
    expect(prod1PostsAfterNewOrder[1].body.quantity).toBe(1);
  });

  test('W3 (helper): si sube la cantidad entre intentos (de 2 a 5), envia solo la diferencia (+3)', async () => {
    expect(typeof syncAndConfirmWaiterOrder).toBe('function');

    const server = createMockServer({ confirmFailuresRemaining: 1 });

    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w3',
        [{ productId: 'prod-1', quantity: 2, notes: '  sin picante ', productName: 'Hamburguesa', unitPrice: 25000 }],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w3',
        [{ productId: 'prod-1', quantity: 5, notes: 'sin picante', productName: 'Hamburguesa', unitPrice: 25000 }],
        { tableId: 'tbl-1' }
      )
    ).resolves.toBeDefined();

    const addPosts = server.captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST'
    );
    expect(addPosts).toHaveLength(2);
    expect(addPosts[0].body.quantity).toBe(2);
    expect(addPosts[1].body.quantity).toBe(3);
    expect(addPosts[1].body.sessionId).toBe('sess-w3');
  });

  test('W4 (helper): si baja la cantidad o quita producto con unidades del comensal, resta solo lo suyo via PATCH o DELETE', async () => {
    expect(typeof syncAndConfirmWaiterOrder).toBe('function');

    // Subcaso A: comensal puso 2, mesero envio 3 (total 5), luego mesero baja a 1 -> PATCH a 3
    const serverA = createMockServer({
      confirmFailuresRemaining: 1,
      initialCartBySession: {
        'sess-w4a': [
          {
            cartItemId: 'ci-shared-a',
            productId: 'prod-1',
            productName: 'Hamburguesa',
            unitPrice: 25000,
            quantity: 2,
            notes: 'sin cebolla',
            modifiers: [],
          },
        ],
      },
    });

    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w4a',
        [{ productId: 'prod-1', quantity: 3, notes: 'sin cebolla', productName: 'Hamburguesa', unitPrice: 25000 }],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    expect(serverA.cartsBySession['sess-w4a'][0].quantity).toBe(5);

    await syncAndConfirmWaiterOrder(
      'sess-w4a',
      [{ productId: 'prod-1', quantity: 1, notes: 'sin cebolla', productName: 'Hamburguesa', unitPrice: 25000 }],
      { tableId: 'tbl-1' }
    );

    const getA = serverA.captured.find((r) => r.url.includes('/v1/cart?sessionId=sess-w4a') && r.method === 'GET');
    const patchA = serverA.captured.find((r) => r.url.includes('/v1/cart/items/ci-shared-a') && r.method === 'PATCH');
    expect(getA).toBeDefined();
    expect(patchA).toBeDefined();
    expect(patchA?.body).toEqual({ sessionId: 'sess-w4a', quantity: 3 });

    // Subcaso B: comensal puso 2, mesero envio 3 (total 5), luego mesero quita prod-1 -> PATCH a 2
    const serverB = createMockServer({
      confirmFailuresRemaining: 1,
      initialCartBySession: {
        'sess-w4b': [
          {
            cartItemId: 'ci-shared-b',
            productId: 'prod-1',
            productName: 'Hamburguesa',
            unitPrice: 25000,
            quantity: 2,
            modifiers: [],
          },
        ],
      },
    });

    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w4b',
        [
          { productId: 'prod-1', quantity: 3, productName: 'Hamburguesa', unitPrice: 25000 },
          { productId: 'prod-2', quantity: 1, productName: 'Limonada', unitPrice: 10000 },
        ],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    await syncAndConfirmWaiterOrder(
      'sess-w4b',
      [{ productId: 'prod-2', quantity: 1, productName: 'Limonada', unitPrice: 10000 }],
      { tableId: 'tbl-1' }
    );

    const patchB = serverB.captured.find((r) => r.url.includes('/v1/cart/items/ci-shared-b') && r.method === 'PATCH');
    expect(patchB).toBeDefined();
    expect(patchB?.body).toEqual({ sessionId: 'sess-w4b', quantity: 2 });
    expect(
      serverB.captured.filter((r) => r.url.includes('/v1/cart/items') && r.method === 'POST' && r.body.productId === 'prod-2')
    ).toHaveLength(1);

    // Subcaso C: solo el mesero envio prod-1 (3 uds), luego quita prod-1 -> DELETE ?sessionId=
    const serverC = createMockServer({ confirmFailuresRemaining: 1 });

    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w4c',
        [
          { productId: 'prod-1', quantity: 3, productName: 'Hamburguesa', unitPrice: 25000 },
          { productId: 'prod-2', quantity: 1, productName: 'Limonada', unitPrice: 10000 },
        ],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    await syncAndConfirmWaiterOrder(
      'sess-w4c',
      [{ productId: 'prod-2', quantity: 1, productName: 'Limonada', unitPrice: 10000 }],
      { tableId: 'tbl-1' }
    );

    const delC = serverC.captured.find(
      (r) => r.url.includes('/v1/cart/items/') && r.url.includes('sessionId=sess-w4c') && r.method === 'DELETE'
    );
    expect(delC).toBeDefined();
  });

  test('W5a (helper): discardPendingWaiterCart retira solo lo del mesero y no lanza si falla limpieza', async () => {
    expect(typeof syncAndConfirmWaiterOrder).toBe('function');
    expect(typeof discardPendingWaiterCart).toBe('function');

    const server = createMockServer({
      confirmFailuresRemaining: 1,
      initialCartBySession: {
        'sess-w5a': [
          {
            cartItemId: 'ci-guest-1',
            productId: 'prod-1',
            productName: 'Hamburguesa',
            unitPrice: 25000,
            quantity: 2,
            modifiers: [],
          },
        ],
      },
    });

    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w5a',
        [
          { productId: 'prod-1', quantity: 3, productName: 'Hamburguesa', unitPrice: 25000 },
          { productId: 'prod-2', quantity: 1, productName: 'Limonada', unitPrice: 10000 },
        ],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    await discardPendingWaiterCart('sess-w5a');

    expect(server.cartsBySession['sess-w5a']).toHaveLength(1);
    expect(server.cartsBySession['sess-w5a'][0]).toMatchObject({
      cartItemId: 'ci-guest-1',
      productId: 'prod-1',
      quantity: 2,
    });
    expect(
      server.captured.some((r) => r.url.includes('/v1/cart/items/ci-guest-1') && r.method === 'PATCH')
    ).toBe(true);
    expect(
      server.captured.some((r) => r.url.includes('sessionId=sess-w5a') && r.method === 'DELETE')
    ).toBe(true);

    // Si falla limpieza (GET 500), no debe lanzar
    createMockServer({
      confirmFailuresRemaining: 1,
      failCartGet: true,
    });
    await expect(
      syncAndConfirmWaiterOrder(
        'sess-w5b',
        [{ productId: 'prod-1', quantity: 1, productName: 'Hamburguesa', unitPrice: 25000 }],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    await expect(discardPendingWaiterCart('sess-w5b')).resolves.toBeUndefined();
  });

  test('W5b (meseros/page.tsx): abandonar tras fallo limpia carrito y no bloquea si falla limpieza', async () => {
    const server = createMockServer({
      staffOpenSessionId: 'sess-abandon-m',
      confirmFailuresRemaining: 1,
      failCartDelete: true,
    });

    render(<WaiterTerminalPage />);

    await waitFor(() => expect(screen.getByTestId('table-card-tbl-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('table-card-tbl-1'));

    await waitFor(() => expect(screen.getByTestId('step-2-menu')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('btn-add-product-prod-1'));
    fireEvent.click(screen.getByText(/Revisar Pedido/i));

    await waitFor(() => expect(screen.getByTestId('step-3-review')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('btn-send-to-kitchen'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Error temporal al confirmar comanda/i);
    });

    // Volver al paso 1 (abandono tras fallo)
    fireEvent.click(screen.getByRole('button', { name: /1\. Seleccionar Mesa/i }));

    await waitFor(() => {
      expect(screen.getByTestId('step-1-tables')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        server.captured.some(
          (r) => r.url.includes('/v1/cart?sessionId=sess-abandon-m') && r.method === 'GET'
        )
      ).toBe(true);
      expect(
        server.captured.some(
          (r) =>
            r.url.includes('/v1/cart/items/') &&
            r.url.includes('sessionId=sess-abandon-m') &&
            r.method === 'DELETE'
        )
      ).toBe(true);
    });
  });

  test('W5c (terminal-mesero/page.tsx): cerrar modal tras fallo limpia carrito y no bloquea si falla limpieza', async () => {
    const server = createMockServer({
      staffOpenSessionId: 'sess-abandon-tm',
      confirmFailuresRemaining: 1,
      failCartGet: true,
    });

    render(<TerminalMeseroPage />);

    const openBtns = await screen.findAllByRole('button', { name: /Abrir y Pedir/i });
    fireEvent.click(openBtns[0]);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    const addButtons = screen.getAllByRole('button', { name: /\+ Agregar/i });
    fireEvent.click(addButtons[0]);

    fireEvent.click(screen.getByRole('button', { name: /Enviar a Cocina/i }));

    await waitFor(() => {
      expect(screen.getByText(/Error temporal al confirmar comanda/i)).toBeInTheDocument();
    });

    // Cerrar / cancelar comanda tras el fallo (X)
    fireEvent.click(screen.getByText('✕'));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        server.captured.some(
          (r) =>
            r.url.includes('/v1/cart?sessionId=sess-abandon-tm') && r.method === 'GET'
        )
      ).toBe(true);
    });
  });

  test('W5d (meseros/page.tsx): "Cambiar Mesa" en paso 2 tras fallo limpia carrito y permite elegir otra mesa', async () => {
    const server = createMockServer({
      staffOpenSessionId: 'sess-abandon-cambiar',
      confirmFailuresRemaining: 1,
    });

    render(<WaiterTerminalPage />);

    await waitFor(() => expect(screen.getByTestId('table-card-tbl-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('table-card-tbl-1'));

    await waitFor(() => expect(screen.getByTestId('step-2-menu')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('btn-add-product-prod-1'));
    fireEvent.click(screen.getByText(/Revisar Pedido/i));

    await waitFor(() => expect(screen.getByTestId('step-3-review')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('btn-send-to-kitchen'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Error temporal al confirmar comanda/i);
    });

    // Volver al paso 2 y presionar "Cambiar Mesa"
    fireEvent.click(screen.getByRole('button', { name: /Agregar más productos/i }));
    await waitFor(() => expect(screen.getByTestId('step-2-menu')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Cambiar Mesa/i }));

    await waitFor(() => {
      expect(screen.getByTestId('step-1-tables')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        server.captured.some(
          (r) =>
            r.url.includes('/v1/cart/items/') &&
            r.url.includes('sessionId=sess-abandon-cambiar') &&
            r.method === 'DELETE'
        )
      ).toBe(true);
    });
    expect(server.cartsBySession['sess-abandon-cambiar']).toHaveLength(0);
  });

  test('W5e (terminal-mesero/page.tsx): cerrar modal tras fallo retira solo lo del mesero y conserva unidades del comensal', async () => {
    const server = createMockServer({
      staffOpenSessionId: 'sess-abandon-tm-clean',
      confirmFailuresRemaining: 1,
      initialCartBySession: {
        'sess-abandon-tm-clean': [
          {
            cartItemId: 'ci-guest-tm',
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

    const openBtns = await screen.findAllByRole('button', { name: /Abrir y Pedir/i });
    fireEvent.click(openBtns[0]);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    const addButtons = screen.getAllByRole('button', { name: /\+ Agregar/i });
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);

    fireEvent.click(screen.getByRole('button', { name: /Enviar a Cocina/i }));

    await waitFor(() => {
      expect(screen.getByText(/Error temporal al confirmar comanda/i)).toBeInTheDocument();
    });

    // Cancelar/cerrar modal tras fallo
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(server.cartsBySession['sess-abandon-tm-clean']).toHaveLength(1);
    });
    expect(server.cartsBySession['sess-abandon-tm-clean'][0]).toMatchObject({
      cartItemId: 'ci-guest-tm',
      productId: 'prod-1',
      quantity: 2,
    });
  });
});
