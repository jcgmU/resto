import { ApiClient } from '../src/lib/api';
import {
  fetchMenu,
  makeLineKey,
  syncAndConfirmWaiterOrder,
  resetWaiterCartSyncState,
  WaiterSelectedModifier,
} from '../src/lib/api/waiter';

interface CapturedRequest {
  url: string;
  method: string;
  body: any;
}

interface MockCartLine {
  cartItemId: string;
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  notes?: string;
  modifiers: Array<{ groupId: string; optionId: string }>;
  display?: {
    productName: string;
    unitPrice: number;
    modifierNames: string[];
  };
}

function jsonRes(data: any, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => data,
  };
}

describe('Waiter API - Modificadores (G1)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    ApiClient.token = 'test-waiter-token';
    resetWaiterCartSyncState();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    ApiClient.token = null;
    resetWaiterCartSyncState();
  });

  it('1. fetchMenu devuelve modifierGroups normalizados igual que PwaApiClient', async () => {
    const captured: CapturedRequest[] = [];
    global.fetch = jest.fn(async (url: any, opts: any = {}) => {
      const body = opts?.body ? JSON.parse(opts.body) : null;
      captured.push({ url: String(url), method: opts?.method || 'GET', body });
      return jsonRes({
        data: {
          categories: [{ id: 'cat-1', name: 'Parrilla', sortOrder: 1 }],
          products: [
            {
              id: 'prod-steak',
              name: 'Churrasco 300g',
              description: 'Corte a la parrilla',
              price: '42000',
              isAvailable: true,
              category: { id: 'cat-1', name: 'Parrilla' },
              modifierGroups: [
                {
                  id: 'grp-term',
                  name: 'Término',
                  minSelections: 1,
                  maxSelections: 1,
                  isRequired: 1,
                  options: [
                    { id: 'opt-med', name: 'Medio', priceDelta: '0', isDefault: 1 },
                    { id: 'opt-well', name: 'Bien cocido', priceDelta: '2500', isDefault: 0 },
                  ],
                },
                {
                  id: 'grp-extras',
                  name: 'Extras',
                  minSelections: null,
                  maxSelections: undefined,
                  isRequired: false,
                  options: null,
                },
              ],
            },
          ],
        },
      });
    }) as any;

    const menu = await fetchMenu();

    expect(captured).toHaveLength(1);
    expect(captured[0].body?.query).toContain('modifierGroups');
    expect(captured[0].body?.query).toContain('minSelections');
    expect(captured[0].body?.query).toContain('maxSelections');
    expect(captured[0].body?.query).toContain('isRequired');
    expect(captured[0].body?.query).toContain('priceDelta');
    expect(captured[0].body?.query).toContain('isDefault');

    const steak = menu.products[0];
    expect(steak.modifierGroups).toEqual([
      {
        id: 'grp-term',
        name: 'Término',
        minSelections: 1,
        maxSelections: 1,
        isRequired: true,
        options: [
          {
            id: 'opt-med',
            groupId: 'grp-term',
            name: 'Medio',
            priceDelta: 0,
            isDefault: true,
          },
          {
            id: 'opt-well',
            groupId: 'grp-term',
            name: 'Bien cocido',
            priceDelta: 2500,
            isDefault: false,
          },
        ],
      },
      {
        id: 'grp-extras',
        name: 'Extras',
        minSelections: 0,
        maxSelections: 0,
        isRequired: false,
        options: [],
      },
    ]);
  });

  it('2. syncAndConfirmWaiterOrder envía modifiers ({ groupId, optionId }) y display.modifierNames', async () => {
    const captured: CapturedRequest[] = [];
    global.fetch = jest.fn(async (url: any, opts: any = {}) => {
      const urlStr = String(url);
      const method = (opts?.method || 'GET').toUpperCase();
      const body = opts?.body ? JSON.parse(opts.body) : null;
      captured.push({ url: urlStr, method, body });

      if (urlStr.includes('/v1/cart/items') && method === 'POST') {
        return jsonRes({ ok: true }, 201);
      }
      if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
        return jsonRes({ orderId: 'ord-1' }, 200);
      }
      return jsonRes({});
    }) as any;

    await syncAndConfirmWaiterOrder(
      'sess-mod-1',
      [
        {
          productId: 'prod-steak',
          productName: 'Churrasco 300g',
          unitPrice: 44500,
          quantity: 1,
          modifiers: [
            {
              groupId: 'grp-term',
              groupName: 'Término',
              optionId: 'opt-med',
              optionName: 'Medio',
              priceDelta: 0,
            },
            {
              groupId: 'grp-side',
              groupName: 'Acompañamiento',
              optionId: 'opt-fries',
              optionName: 'Papas francesas',
              priceDelta: 2500,
            },
          ],
        },
      ],
      { tableId: 'tbl-1' }
    );

    const postItems = captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST'
    );
    expect(postItems).toHaveLength(1);
    expect(postItems[0].body.modifiers).toEqual([
      { groupId: 'grp-term', optionId: 'opt-med' },
      { groupId: 'grp-side', optionId: 'opt-fries' },
    ]);
    expect(postItems[0].body.display).toEqual({
      productName: 'Churrasco 300g',
      unitPrice: 44500,
      modifierNames: ['Medio', 'Papas francesas'],
    });
  });

  it('3. el mismo platillo con dos modificadores distintos produce dos POST /v1/cart/items distintos', async () => {
    const captured: CapturedRequest[] = [];
    global.fetch = jest.fn(async (url: any, opts: any = {}) => {
      const urlStr = String(url);
      const method = (opts?.method || 'GET').toUpperCase();
      const body = opts?.body ? JSON.parse(opts.body) : null;
      captured.push({ url: urlStr, method, body });

      if (urlStr.includes('/v1/cart/items') && method === 'POST') {
        return jsonRes({ ok: true }, 201);
      }
      if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
        return jsonRes({ orderId: 'ord-2' }, 200);
      }
      return jsonRes({});
    }) as any;

    const modA: WaiterSelectedModifier[] = [
      {
        groupId: 'grp-term',
        groupName: 'Término',
        optionId: 'opt-med',
        optionName: 'Medio',
        priceDelta: 0,
      },
    ];
    const modB: WaiterSelectedModifier[] = [
      {
        groupId: 'grp-term',
        groupName: 'Término',
        optionId: 'opt-well',
        optionName: 'Bien cocido',
        priceDelta: 0,
      },
    ];

    expect(makeLineKey('prod-steak', '', modA)).not.toBe(
      makeLineKey('prod-steak', '', modB)
    );
    expect(makeLineKey('prod-steak', '')).toBe(JSON.stringify(['prod-steak', '']));

    await syncAndConfirmWaiterOrder(
      'sess-mod-2',
      [
        {
          productId: 'prod-steak',
          productName: 'Churrasco 300g',
          unitPrice: 42000,
          quantity: 1,
          modifiers: modA,
        },
        {
          productId: 'prod-steak',
          productName: 'Churrasco 300g',
          unitPrice: 42000,
          quantity: 2,
          modifiers: modB,
        },
      ],
      { tableId: 'tbl-1' }
    );

    const postItems = captured.filter(
      (r) => r.url.includes('/v1/cart/items') && r.method === 'POST'
    );
    expect(postItems).toHaveLength(2);
    expect(postItems[0].body.modifiers).toEqual([
      { groupId: 'grp-term', optionId: 'opt-med' },
    ]);
    expect(postItems[0].body.display.modifierNames).toEqual(['Medio']);
    expect(postItems[0].body.quantity).toBe(1);

    expect(postItems[1].body.modifiers).toEqual([
      { groupId: 'grp-term', optionId: 'opt-well' },
    ]);
    expect(postItems[1].body.display.modifierNames).toEqual(['Bien cocido']);
    expect(postItems[1].body.quantity).toBe(2);
  });

  it('4. decrementar cantidad de línea con modificador A actualiza solo línea A (sin importar orden) y deja línea B intacta', async () => {
    const captured: CapturedRequest[] = [];
    const serverCart: MockCartLine[] = [];
    let confirmFailuresRemaining = 1;
    let seq = 1;

    global.fetch = jest.fn(async (url: any, opts: any = {}) => {
      const urlStr = String(url);
      const method = (opts?.method || 'GET').toUpperCase();
      const body = opts?.body ? JSON.parse(opts.body) : null;
      captured.push({ url: urlStr, method, body });

      if (urlStr.includes('/v1/cart/items') && method === 'POST') {
        // Store modifiers in reversed order on the server to verify order-independent matching
        const reversedMods = Array.isArray(body?.modifiers)
          ? [...body.modifiers].reverse()
          : [];
        serverCart.push({
          cartItemId: `ci-${seq++}`,
          productId: body.productId,
          productName: body.display?.productName || 'Producto',
          unitPrice: body.display?.unitPrice || 0,
          quantity: Number(body.quantity || 0),
          notes: body.notes,
          modifiers: reversedMods,
          display: body.display,
        });
        return jsonRes({ items: serverCart }, 201);
      }

      if (urlStr.includes('/v1/cart/items/') && method === 'PATCH') {
        const cartItemId = decodeURIComponent(
          urlStr.split('/v1/cart/items/')[1].split('?')[0]
        );
        const target = serverCart.find((i) => i.cartItemId === cartItemId);
        if (!target) return jsonRes({ message: 'Not found' }, 404);
        target.quantity = Number(body.quantity);
        return jsonRes({ items: serverCart }, 200);
      }

      if (urlStr.includes('/v1/cart/items/') && method === 'DELETE') {
        const cartItemId = decodeURIComponent(
          urlStr.split('/v1/cart/items/')[1].split('?')[0]
        );
        const idx = serverCart.findIndex((i) => i.cartItemId === cartItemId);
        if (idx >= 0) serverCart.splice(idx, 1);
        return jsonRes({ items: serverCart }, 200);
      }

      if (urlStr.includes('/v1/cart') && method === 'GET') {
        return jsonRes({ items: serverCart }, 200);
      }

      if (urlStr.includes('/v1/cart/confirm') && method === 'POST') {
        if (confirmFailuresRemaining > 0) {
          confirmFailuresRemaining -= 1;
          return jsonRes({ message: 'Fallo temporal confirm' }, 500);
        }
        return jsonRes({ orderId: 'ord-3', items: serverCart }, 200);
      }

      return jsonRes({});
    }) as any;

    const modsA = [
      {
        groupId: 'grp-term',
        groupName: 'Término',
        optionId: 'opt-med',
        optionName: 'Medio',
        priceDelta: 0,
      },
      {
        groupId: 'grp-side',
        groupName: 'Acompañamiento',
        optionId: 'opt-fries',
        optionName: 'Papas',
        priceDelta: 2000,
      },
    ];
    const modsB = [
      {
        groupId: 'grp-term',
        groupName: 'Término',
        optionId: 'opt-well',
        optionName: 'Bien cocido',
        priceDelta: 0,
      },
    ];

    // First attempt: both lines posted, confirm fails
    await expect(
      syncAndConfirmWaiterOrder(
        'sess-mod-3',
        [
          {
            productId: 'prod-steak',
            productName: 'Churrasco 300g',
            unitPrice: 44000,
            quantity: 2,
            modifiers: modsA,
          },
          {
            productId: 'prod-steak',
            productName: 'Churrasco 300g',
            unitPrice: 42000,
            quantity: 1,
            modifiers: modsB,
          },
        ],
        { tableId: 'tbl-1' }
      )
    ).rejects.toThrow();

    expect(serverCart).toHaveLength(2);
    const lineAId = serverCart[0].cartItemId;
    const lineBId = serverCart[1].cartItemId;

    // Retry: decrease line A from 2 -> 1, keep line B at 1
    await syncAndConfirmWaiterOrder(
      'sess-mod-3',
      [
        {
          productId: 'prod-steak',
          productName: 'Churrasco 300g',
          unitPrice: 44000,
          quantity: 1,
          modifiers: modsA,
        },
        {
          productId: 'prod-steak',
          productName: 'Churrasco 300g',
          unitPrice: 42000,
          quantity: 1,
          modifiers: modsB,
        },
      ],
      { tableId: 'tbl-1' }
    );

    const patchCalls = captured.filter(
      (r) => r.url.includes('/v1/cart/items/') && r.method === 'PATCH'
    );
    const deleteCalls = captured.filter(
      (r) => r.url.includes('/v1/cart/items/') && r.method === 'DELETE'
    );

    expect(patchCalls).toHaveLength(1);
    expect(patchCalls[0].url).toContain(`/v1/cart/items/${lineAId}`);
    expect(patchCalls[0].body.quantity).toBe(1);
    expect(deleteCalls).toHaveLength(0);

    const finalLineA = serverCart.find((i) => i.cartItemId === lineAId);
    const finalLineB = serverCart.find((i) => i.cartItemId === lineBId);
    expect(finalLineA?.quantity).toBe(1);
    expect(finalLineB?.quantity).toBe(1);
  });
});
