import { ApiClient } from '../src/lib/api';
import { syncAndConfirmWaiterOrder, discardPendingWaiterCart, resetWaiterCartSyncState } from '../src/lib/api/waiter';

type Line = { cartItemId: string; productId: string; quantity: number; notes?: string; modifiers: any[] };
function server(initial: Line[] = []) {
  const s: any = { cart: initial, confirmed: [] as Line[][], failConfirm: 0, offline: false, getDelay: 0 };
  let seq = 0;
  jest.spyOn(ApiClient, 'request').mockImplementation(async (url: string, o: any = {}) => {
    const m = o.method || 'GET';
    if (m === 'GET' && s.getDelay) await new Promise((r) => setTimeout(r, s.getDelay));
    if (s.offline) throw new Error('offline');
    const body = o.body ? JSON.parse(o.body) : {};
    if (url.includes('/confirm')) {
      if (s.failConfirm-- > 0) throw new Error('confirm failed');
      s.confirmed.push(s.cart); s.cart = []; return {};
    }
    if (m === 'POST') {
      const l = s.cart.find((x: Line) => x.productId === body.productId && !x.modifiers.length);
      if (l) l.quantity += body.quantity;
      else s.cart.push({ cartItemId: `c${seq++}`, productId: body.productId, quantity: body.quantity, modifiers: [] });
      return {};
    }
    const id = decodeURIComponent((url.split('/items/')[1] || '').split('?')[0]);
    if (m === 'PATCH') s.cart.find((x: Line) => x.cartItemId === id).quantity = body.quantity;
    if (m === 'DELETE') s.cart = s.cart.filter((x: Line) => x.cartItemId !== id);
    return { items: s.cart.map((x: Line) => ({ ...x })) };
  });
  return s;
}
const order = [{ productId: 'burger', quantity: 2 }] as any;
beforeEach(() => resetWaiterCartSyncState());
afterEach(() => jest.restoreAllMocks());

test('A: discard fails offline, waiter starts again -> 2 burgers, not 4', async () => {
  const s = server(); s.failConfirm = 1;
  await expect(syncAndConfirmWaiterOrder('s', order, {} as any)).rejects.toThrow();
  s.offline = true; await discardPendingWaiterCart('s'); s.offline = false;
  await syncAndConfirmWaiterOrder('s', order, {} as any);
  expect(s.confirmed[0].map((l: Line) => l.quantity)).toEqual([2]);
});

test('B: own line already gone, diner line with extras must stay', async () => {
  const s = server(); s.failConfirm = 1;
  await expect(syncAndConfirmWaiterOrder('s', order, {} as any)).rejects.toThrow();
  s.cart = [{ cartItemId: 'diner', productId: 'burger', quantity: 1, modifiers: [{ optionId: 'cheese' }] }];
  await discardPendingWaiterCart('s');
  expect(s.cart.map((l: Line) => l.cartItemId)).toEqual(['diner']);
});

test('C: new order for the same table while the discard is still running -> 2 burgers', async () => {
  const s = server(); s.failConfirm = 1;
  await expect(syncAndConfirmWaiterOrder('s', order, {} as any)).rejects.toThrow();
  s.getDelay = 100;
  const discard = discardPendingWaiterCart('s');
  await new Promise((r) => setTimeout(r, 10));
  await syncAndConfirmWaiterOrder('s', [{ productId: 'burger', quantity: 3 }] as any, {} as any);
  await discard;
  expect(s.confirmed[0].map((l: Line) => l.quantity)).toEqual([3]);
});
