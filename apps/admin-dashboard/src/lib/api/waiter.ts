import { ApiClient } from '../api';
import {
  TableDTO,
  TableSessionDTO,
  ZoneDTO,
  TenantSettingsDTO,
} from '@packages/shared-types';

export interface WaiterCategory {
  id: string;
  name: string;
  sortOrder?: number;
}

export interface WaiterModifierOption {
  id: string;
  groupId?: string;
  name: string;
  priceDelta: number;
  isDefault: boolean;
}

export interface WaiterModifierGroup {
  id: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  options: WaiterModifierOption[];
}

export interface WaiterSelectedModifier {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDelta: number;
}

export interface WaiterProduct {
  id: string;
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  isAvailable: boolean;
  prepTimeMinutes?: number;
  categoryId?: string;
  category?: {
    id: string;
    name: string;
  };
  modifierGroups?: WaiterModifierGroup[];
}

export interface WaiterMenuData {
  categories: WaiterCategory[];
  products: WaiterProduct[];
}

export interface WaiterCartItemInput {
  productId: string;
  quantity: number;
  notes?: string;
  productName?: string;
  unitPrice?: number;
  modifiers?: WaiterSelectedModifier[];
  addedBy?: string;
}

export interface ConfirmWaiterOrderInput {
  tableId?: string;
  notes?: string;
  estimatedMinutes?: number;
}

export interface SyncWaiterCartOptions {
  addedBy?: string;
}

interface SentLineState {
  productId: string;
  notes: string;
  modifiers: Array<{ groupId: string; optionId: string }>;
  quantity: number;
}

const pendingSentCartBySession = new Map<string, Map<string, SentLineState>>();
const failedDiscardBySession = new Set<string>();
const inFlightDiscardBySession = new Map<string, Promise<void>>();

export function normalizeWaiterNote(notes?: string | null): string {
  return typeof notes === 'string' ? notes.trim() : '';
}

function normalizeModifierPairs(
  modifiers?: Array<{ groupId?: string; optionId?: string }> | null
): string[] {
  if (!Array.isArray(modifiers) || modifiers.length === 0) {
    return [];
  }
  return modifiers
    .map((m) => {
      if (!m || typeof m !== 'object') {
        return String(m);
      }
      return `${m.groupId ?? ''}:${m.optionId ?? ''}`;
    })
    .sort();
}

function sameModifierPairs(
  a?: Array<{ groupId?: string; optionId?: string }> | null,
  b?: Array<{ groupId?: string; optionId?: string }> | null
): boolean {
  const pairsA = normalizeModifierPairs(a);
  const pairsB = normalizeModifierPairs(b);
  if (pairsA.length !== pairsB.length) return false;
  for (let i = 0; i < pairsA.length; i++) {
    if (pairsA[i] !== pairsB[i]) return false;
  }
  return true;
}

export function makeLineKey(
  productId: string,
  notes?: string | null,
  modifiers?: Array<{ groupId: string; optionId: string }> | null
): string {
  const pairs = normalizeModifierPairs(modifiers);
  if (pairs.length === 0) {
    return JSON.stringify([productId, normalizeWaiterNote(notes)]);
  }
  return JSON.stringify([productId, normalizeWaiterNote(notes), pairs]);
}

export function resetWaiterCartSyncState(sessionId?: string): void {
  if (sessionId) {
    pendingSentCartBySession.delete(sessionId);
    failedDiscardBySession.delete(sessionId);
    inFlightDiscardBySession.delete(sessionId);
    return;
  }
  pendingSentCartBySession.clear();
  failedDiscardBySession.clear();
  inFlightDiscardBySession.clear();
}

export function forgetWaiterCartSession(sessionId: string): void {
  if (!sessionId) return;
  pendingSentCartBySession.delete(sessionId);
  failedDiscardBySession.delete(sessionId);
}

function getOrCreateSessionSentMap(sessionId: string): Map<string, SentLineState> {
  let sessionMap = pendingSentCartBySession.get(sessionId);
  if (!sessionMap) {
    sessionMap = new Map<string, SentLineState>();
    pendingSentCartBySession.set(sessionId, sessionMap);
  }
  return sessionMap;
}

function findMatchingServerCartItem(
  serverItems: any[],
  productId: string,
  normalizedNotes: string,
  modifiers?: Array<{ groupId?: string; optionId?: string }> | null
): any | undefined {
  return serverItems.find(
    (line) =>
      line &&
      line.productId === productId &&
      normalizeWaiterNote(line.notes) === normalizedNotes &&
      sameModifierPairs(line.modifiers, modifiers)
  );
}

export async function fetchTables(): Promise<TableDTO[]> {
  const res = await ApiClient.request('/v1/tables');
  const payload = res?.data ?? res;
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.tables)) return payload.tables;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

export async function fetchZones(): Promise<ZoneDTO[]> {
  const res = await ApiClient.request('/v1/zones');
  const payload = res?.data ?? res;
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.zones)) return payload.zones;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

export async function staffOpenSession(tableId: string): Promise<{ session: TableSessionDTO }> {
  const res = await ApiClient.request('/v1/sessions/staff-open', {
    method: 'POST',
    body: JSON.stringify({ tableId }),
  });
  return res?.data ?? res;
}

export const staffOpenTableSession = staffOpenSession;

export async function fetchMenu(): Promise<WaiterMenuData> {
  const res = await ApiClient.request('/v1/graphql', {
    method: 'POST',
    body: JSON.stringify({
      query: `
        query WaiterMenu {
          categories {
            id
            name
            sortOrder
          }
          products {
            id
            name
            description
            price
            imageUrl
            isAvailable
            prepTimeMinutes
            category {
              id
              name
            }
            modifierGroups {
              id
              name
              minSelections
              maxSelections
              isRequired
              options {
                id
                name
                priceDelta
                isDefault
              }
            }
          }
        }
      `,
    }),
  });

  if (res?.data?.errors && res.data.errors.length > 0) {
    throw new Error(res.data.errors[0].message || 'Error en consulta GraphQL');
  }

  const payload = res?.data?.data || res?.data || res;
  const categories: WaiterCategory[] = payload?.categories || [];
  const rawProducts: any[] = payload?.products || [];
  const products: WaiterProduct[] = rawProducts.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    price: Number(p.price) || 0,
    imageUrl: p.imageUrl,
    isAvailable: p.isAvailable !== false,
    prepTimeMinutes: p.prepTimeMinutes,
    categoryId: p.categoryId ?? p.category?.id,
    category: p.category,
    modifierGroups: (p.modifierGroups || []).map((mg: any) => ({
      id: mg.id,
      name: mg.name,
      minSelections: mg.minSelections ?? 0,
      maxSelections: mg.maxSelections ?? 0,
      isRequired: Boolean(mg.isRequired),
      options: Array.isArray(mg.options)
        ? mg.options.map((opt: any) => ({
            id: opt.id,
            groupId: opt.groupId || mg.id,
            name: opt.name,
            priceDelta: Number(opt.priceDelta || 0),
            isDefault: Boolean(opt.isDefault),
          }))
        : [],
    })),
  }));

  return { categories, products };
}

export function getAuthenticatedStaffUser(): string {
  // 1. Check localStorage for stored user object
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const stored = window.localStorage.getItem('resto_user') || window.localStorage.getItem('user');
      if (stored) {
        const u = JSON.parse(stored);
        if (u?.displayName && typeof u.displayName === 'string' && u.displayName.trim()) {
          return u.displayName.trim();
        }
        if (u?.name && typeof u.name === 'string' && u.name.trim()) {
          return u.name.trim();
        }
        if (u?.email && typeof u.email === 'string' && u.email.trim()) {
          return u.email.trim();
        }
      }
    } catch {}
  }

  // 2. Check JWT token from ApiClient or localStorage
  const token =
    ApiClient.token ||
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem('resto_access_token') || window.localStorage.getItem('token')
      : null);

  if (token) {
    try {
      const parts = token.split('.');
      if (parts.length === 3) {
        const base64Url = parts[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        let decoded = '';
        if (typeof atob === 'function') {
          decoded = atob(base64);
        } else if (typeof Buffer !== 'undefined') {
          decoded = Buffer.from(base64, 'base64').toString('utf-8');
        }
        if (decoded) {
          const claims = JSON.parse(decoded);
          if (claims?.displayName && typeof claims.displayName === 'string' && claims.displayName.trim()) {
            return claims.displayName.trim();
          }
          if (claims?.name && typeof claims.name === 'string' && claims.name.trim()) {
            return claims.name.trim();
          }
          if (claims?.email && typeof claims.email === 'string' && claims.email.trim()) {
            return claims.email.trim();
          }
          if (claims?.sub && typeof claims.sub === 'string' && claims.sub.trim()) {
            return claims.sub.trim();
          }
        }
      } else if (!token.includes('.')) {
        return token;
      }
    } catch {}
  }

  // 3. Fallback
  return 'Personal de Sala';
}

export async function addWaiterCartItem(
  sessionId: string,
  item: WaiterCartItemInput
): Promise<any> {
  const effectiveAddedBy = item.addedBy?.trim() || getAuthenticatedStaffUser();
  const rawModifiers = Array.isArray(item.modifiers) ? item.modifiers : [];
  const payloadModifiers = rawModifiers.map((m) => ({
    groupId: m.groupId,
    optionId: m.optionId,
  }));
  const modifierNames = rawModifiers
    .map((m) => m.optionName)
    .filter((name): name is string => typeof name === 'string' && name.trim().length > 0);

  const res = await ApiClient.request('/v1/cart/items', {
    method: 'POST',
    headers: {
      'x-session-id': sessionId,
    },
    body: JSON.stringify({
      sessionId,
      productId: item.productId,
      quantity: item.quantity,
      notes: item.notes?.trim() ? item.notes.trim() : undefined,
      addedBy: effectiveAddedBy,
      display: {
        productName: item.productName || 'Producto',
        unitPrice: item.unitPrice || 0,
        modifierNames,
      },
      modifiers: payloadModifiers,
    }),
  });
  return res?.data ?? res;
}

export async function confirmWaiterOrder(
  sessionId: string,
  data: ConfirmWaiterOrderInput
): Promise<any> {
  const res = await ApiClient.request('/v1/cart/confirm', {
    method: 'POST',
    headers: {
      'x-session-id': sessionId,
    },
    body: JSON.stringify({
      sessionId,
      tableId: data.tableId,
      notes: data.notes?.trim() ? data.notes.trim() : undefined,
      estimatedMinutes: data.estimatedMinutes,
    }),
  });
  forgetWaiterCartSession(sessionId);
  return res?.data ?? res;
}

export async function fetchWaiterCart(sessionId: string): Promise<{ items: any[] }> {
  const res = await ApiClient.request(
    `/v1/cart?sessionId=${encodeURIComponent(sessionId)}`,
    { method: 'GET' }
  );
  const payload = res?.data ?? res;
  const items = Array.isArray(payload?.items)
    ? payload.items
    : Array.isArray(payload?.cart?.items)
    ? payload.cart.items
    : Array.isArray(payload)
    ? payload
    : [];
  return { ...(typeof payload === 'object' && payload ? payload : {}), items };
}

export async function updateWaiterCartItemQuantity(
  sessionId: string,
  cartItemId: string,
  quantity: number
): Promise<any> {
  const res = await ApiClient.request(
    `/v1/cart/items/${encodeURIComponent(cartItemId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        sessionId,
        quantity,
      }),
    }
  );
  return res?.data ?? res;
}

export async function removeWaiterCartItem(
  sessionId: string,
  cartItemId: string
): Promise<any> {
  const res = await ApiClient.request(
    `/v1/cart/items/${encodeURIComponent(cartItemId)}?sessionId=${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  );
  return res?.data ?? res;
}

async function subtractFromServerCartLine(
  sessionId: string,
  serverItems: any[],
  sentMap: Map<string, SentLineState>,
  key: string,
  sentEntry: SentLineState,
  desiredQty: number
): Promise<void> {
  const delta = sentEntry.quantity - desiredQty;
  if (delta <= 0) return;

  const serverItem = findMatchingServerCartItem(
    serverItems,
    sentEntry.productId,
    sentEntry.notes,
    sentEntry.modifiers
  );

  if (!serverItem) {
    sentMap.delete(key);
    return;
  }

  const cartItemId = serverItem.cartItemId || serverItem.id;
  if (!cartItemId) {
    sentMap.delete(key);
    return;
  }

  const currentServerQty = Number(serverItem.quantity) || 0;
  const nextServerQty = currentServerQty - delta;

  if (nextServerQty > 0) {
    await updateWaiterCartItemQuantity(sessionId, cartItemId, nextServerQty);
    serverItem.quantity = nextServerQty;
    if (desiredQty > 0) {
      sentMap.set(key, { ...sentEntry, quantity: desiredQty });
    } else {
      sentMap.delete(key);
    }
    return;
  }

  await removeWaiterCartItem(sessionId, cartItemId);
  const idx = serverItems.indexOf(serverItem);
  if (idx >= 0) serverItems.splice(idx, 1);
  sentMap.delete(key);
}

/**
 * Sincroniza únicamente la diferencia entre los ítems deseados por el mesero
 * y lo ya enviado previamente en esa sesión, preservando unidades del comensal.
 */
export async function syncWaiterCartItems(
  sessionId: string,
  items: WaiterCartItemInput[],
  options?: SyncWaiterCartOptions
): Promise<void> {
  if (!sessionId) {
    throw new Error('sessionId requerido para sincronizar carrito');
  }

  while (inFlightDiscardBySession.has(sessionId)) {
    await inFlightDiscardBySession.get(sessionId);
  }

  if (failedDiscardBySession.has(sessionId)) {
    await runDiscardPendingWaiterCart(sessionId, true);
  }

  const sentMap = getOrCreateSessionSentMap(sessionId);
  const desiredMap = new Map<string, WaiterCartItemInput & { notes: string }>();

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    if (qty <= 0) continue;
    const normalizedNotes = normalizeWaiterNote(item.notes);
    const key = makeLineKey(item.productId, normalizedNotes, item.modifiers);
    const existing = desiredMap.get(key);
    if (existing) {
      existing.quantity += qty;
    } else {
      desiredMap.set(key, {
        ...item,
        quantity: qty,
        notes: normalizedNotes,
        addedBy: item.addedBy?.trim() || options?.addedBy?.trim(),
      });
    }
  }

  const linesToDecrease: Array<{
    key: string;
    sentEntry: SentLineState;
    desiredQty: number;
  }> = [];

  for (const [key, sentEntry] of sentMap.entries()) {
    const desiredQty = desiredMap.get(key)?.quantity ?? 0;
    if (desiredQty < sentEntry.quantity) {
      linesToDecrease.push({ key, sentEntry, desiredQty });
    }
  }

  if (linesToDecrease.length > 0) {
    const serverCart = await fetchWaiterCart(sessionId);
    const serverItems = Array.isArray(serverCart.items)
      ? serverCart.items.map((line: any) => ({ ...line }))
      : [];

    for (const entry of linesToDecrease) {
      await subtractFromServerCartLine(
        sessionId,
        serverItems,
        sentMap,
        entry.key,
        entry.sentEntry,
        entry.desiredQty
      );
    }
  }

  for (const [key, desired] of desiredMap.entries()) {
    const sentQty = sentMap.get(key)?.quantity ?? 0;
    const delta = desired.quantity - sentQty;
    if (delta <= 0) continue;

    await addWaiterCartItem(sessionId, {
      ...desired,
      quantity: delta,
      notes: desired.notes,
    });

    // Registrar inmediatamente tras cada POST exitoso (no al final del lote)
    sentMap.set(key, {
      productId: desired.productId,
      notes: desired.notes,
      modifiers: Array.isArray(desired.modifiers)
        ? desired.modifiers.map((m) => ({ groupId: m.groupId, optionId: m.optionId }))
        : [],
      quantity: sentQty + delta,
    });
  }

  if (sentMap.size === 0) {
    pendingSentCartBySession.delete(sessionId);
  }
}

/**
 * Sincroniza diferencias del carrito de mesero y confirma la orden.
 */
export async function syncAndConfirmWaiterOrder(
  sessionId: string,
  items: WaiterCartItemInput[],
  confirmData: ConfirmWaiterOrderInput,
  options?: SyncWaiterCartOptions
): Promise<any> {
  await syncWaiterCartItems(sessionId, items, options);
  return confirmWaiterOrder(sessionId, confirmData);
}

async function runDiscardPendingWaiterCart(
  sessionId: string,
  throwOnError: boolean
): Promise<void> {
  const sentMap = pendingSentCartBySession.get(sessionId);
  if (!sentMap || sentMap.size === 0) {
    pendingSentCartBySession.delete(sessionId);
    failedDiscardBySession.delete(sessionId);
    return;
  }

  let firstError: unknown = null;

  try {
    const serverCart = await fetchWaiterCart(sessionId);
    const serverItems = Array.isArray(serverCart.items)
      ? serverCart.items.map((line: any) => ({ ...line }))
      : [];

    for (const [key, sentEntry] of Array.from(sentMap.entries())) {
      if (sentEntry.quantity <= 0) {
        sentMap.delete(key);
        continue;
      }
      try {
        await subtractFromServerCartLine(
          sessionId,
          serverItems,
          sentMap,
          key,
          sentEntry,
          0
        );
      } catch (err) {
        if (!firstError) {
          firstError = err;
        }
      }
    }
  } catch (err) {
    firstError = err;
  }

  if (sentMap.size === 0) {
    pendingSentCartBySession.delete(sessionId);
    failedDiscardBySession.delete(sessionId);
  } else {
    failedDiscardBySession.add(sessionId);
  }

  if (firstError) {
    if (throwOnError) {
      throw firstError;
    }
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn('No se pudo limpiar el carrito pendiente del mesero:', firstError);
    }
  }
}

/**
 * Retira del carrito del servidor únicamente las unidades enviadas por el mesero
 * al abandonar la comanda tras un fallo. Nunca lanza ni bloquea la interfaz;
 * si falla, conserva los ítems pendientes para reconciliarlos antes del próximo envío.
 */
export async function discardPendingWaiterCart(
  sessionId: string | null | undefined
): Promise<void> {
  if (!sessionId) return;

  const existing = inFlightDiscardBySession.get(sessionId);
  if (existing) {
    await existing;
  }

  const sentMap = pendingSentCartBySession.get(sessionId);
  if (!sentMap || sentMap.size === 0) {
    pendingSentCartBySession.delete(sessionId);
    failedDiscardBySession.delete(sessionId);
    return;
  }

  const discardPromise = runDiscardPendingWaiterCart(sessionId, false).finally(() => {
    if (inFlightDiscardBySession.get(sessionId) === discardPromise) {
      inFlightDiscardBySession.delete(sessionId);
    }
  });
  inFlightDiscardBySession.set(sessionId, discardPromise);
  await discardPromise;
}

export async function fetchTenantSettings(): Promise<TenantSettingsDTO> {
  const res = await ApiClient.request('/v1/tenant/settings');
  const payload = res?.data ?? res;
  return payload as TenantSettingsDTO;
}
