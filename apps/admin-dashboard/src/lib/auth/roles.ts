export type UserRole =
  | 'ADMIN'
  | 'MANAGER'
  | 'STAFF'
  | 'WAITER'
  | 'CASHIER'
  | 'MONITOR'
  | 'CUSTOMER';

const VALID_ROLES: ReadonlySet<string> = new Set([
  'ADMIN',
  'MANAGER',
  'STAFF',
  'WAITER',
  'CASHIER',
  'MONITOR',
  'CUSTOMER',
]);

export function isValidUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && VALID_ROLES.has(value.trim().toUpperCase());
}

export function normalizeUserRole(value: unknown): UserRole | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return VALID_ROLES.has(normalized) ? (normalized as UserRole) : null;
}

export function getUserRole(token: string | null | undefined): UserRole | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    let decodedJson = '';
    if (typeof window !== 'undefined' && typeof window.atob === 'function') {
      decodedJson = window.atob(padded);
    } else if (typeof Buffer !== 'undefined') {
      decodedJson = Buffer.from(padded, 'base64').toString('utf-8');
    }
    if (!decodedJson) return null;
    const parsed = JSON.parse(decodedJson);
    return normalizeUserRole(parsed?.role);
  } catch {
    return null;
  }
}

export function getHomeRouteForRole(role: UserRole | null): string {
  switch (role) {
    case 'ADMIN':
    case 'MANAGER':
      return '/menu';
    case 'STAFF':
      return '/kds';
    case 'WAITER':
      return '/terminal-mesero';
    case 'CASHIER':
      return '/terminal-caja';
    case 'MONITOR':
      return '/monitor';
    case 'CUSTOMER':
    default:
      return '/login';
  }
}

function matchesPrefix(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

const ROLE_ALLOWED_PREFIXES: Record<Exclude<UserRole, 'ADMIN' | 'MANAGER' | 'CUSTOMER'>, readonly string[]> = {
  STAFF: ['/dashboard', '/mesas', '/kds', '/meseros', '/checkout', '/ajustes'],
  WAITER: ['/terminal-mesero'],
  CASHIER: ['/terminal-caja'],
  MONITOR: ['/monitor'],
};

export function isRouteAllowedForRole(pathname: string, role: UserRole | null): boolean {
  if (!role || role === 'CUSTOMER') return false;
  if (role === 'ADMIN' || role === 'MANAGER') return true;

  const path = (pathname || '').split(/[?#]/)[0].toLowerCase();
  if (
    role === 'STAFF' &&
    (path === '/mesas/gestion' ||
      path.startsWith('/mesas/gestion/') ||
      path === '/mesas/espacios' ||
      path.startsWith('/mesas/espacios/'))
  ) {
    return false;
  }
  const allowed = ROLE_ALLOWED_PREFIXES[role];
  if (!allowed) return false;
  return matchesPrefix(path, allowed);
}
