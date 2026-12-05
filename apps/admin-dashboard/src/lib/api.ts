const ACCESS_TOKEN_KEY = 'resto_access_token';
const REFRESH_TOKEN_KEY = 'resto_refresh_token';
const USER_KEY = 'resto_user';

function getStoredToken(): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  }
  return null;
}

function getStoredRefreshToken(): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage.getItem(REFRESH_TOKEN_KEY);
  }
  return null;
}

function isJwtExpired(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    let decoded: string;
    if (typeof atob === 'function') {
      decoded = atob(padded);
    } else if (typeof Buffer !== 'undefined') {
      decoded = Buffer.from(padded, 'base64').toString('utf-8');
    } else {
      return false;
    }
    const payload = JSON.parse(decoded);
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000 <= Date.now();
    }
    return false;
  } catch {
    return false;
  }
}

type RefreshResult =
  | { ok: true; accessToken: string; refreshToken?: string }
  | { ok: false; kind: 'session_expired' | 'network_error'; error?: any };

export class ApiClient {
  private static _token: string | null = getStoredToken();
  private static _refreshToken: string | null = getStoredRefreshToken();
  private static _authGeneration = 0;
  private static _refreshPromise: Promise<RefreshResult> | null = null;
  private static _refreshGeneration: number | null = null;

  private static _bumpGeneration(): void {
    this._authGeneration += 1;
    this._refreshPromise = null;
    this._refreshGeneration = null;
  }

  private static _writeAccessToken(val: string | null): void {
    this._token = val;
    if (typeof window !== 'undefined' && window.localStorage) {
      if (val) {
        window.localStorage.setItem(ACCESS_TOKEN_KEY, val);
      } else {
        window.localStorage.removeItem(ACCESS_TOKEN_KEY);
      }
    }
  }

  private static _writeRefreshToken(val: string | null): void {
    this._refreshToken = val;
    if (typeof window !== 'undefined' && window.localStorage) {
      if (val) {
        window.localStorage.setItem(REFRESH_TOKEN_KEY, val);
      } else {
        window.localStorage.removeItem(REFRESH_TOKEN_KEY);
      }
    }
  }

  private static _applyRefreshedTokens(accessToken: string, refreshToken?: string): void {
    this._writeAccessToken(accessToken);
    if (refreshToken) {
      this._writeRefreshToken(refreshToken);
    }
  }

  static get token(): string | null {
    if (this._token === null && typeof window !== 'undefined' && window.localStorage) {
      this._token = window.localStorage.getItem(ACCESS_TOKEN_KEY);
    }
    return this._token;
  }

  static set token(val: string | null) {
    this._bumpGeneration();
    this._writeAccessToken(val);
  }

  static get refreshToken(): string | null {
    if (this._refreshToken === null && typeof window !== 'undefined' && window.localStorage) {
      this._refreshToken = window.localStorage.getItem(REFRESH_TOKEN_KEY);
    }
    return this._refreshToken;
  }

  static set refreshToken(val: string | null) {
    this._bumpGeneration();
    this._writeRefreshToken(val);
  }

  private static _createSessionExpiredError(): any {
    const sessionExpiredError: any = new Error('Tu sesión ha expirado. Por favor, inicia sesión nuevamente.');
    sessionExpiredError.status = 401;
    sessionExpiredError.code = 'SESSION_EXPIRED';
    return sessionExpiredError;
  }

  private static _createNetworkError(err?: any): any {
    const networkError: any = new Error(err?.message || 'Error de red');
    networkError.code = 'NETWORK_ERROR';
    return networkError;
  }

  private static async _performRefresh(
    baseUrl: string,
    refreshGen: number,
    refreshTokenToUse: string
  ): Promise<RefreshResult> {
    let refreshedTokens: { accessToken: string; refreshToken?: string } | null = null;
    let failureKind: 'session_expired' | 'network_error' = 'network_error';
    let failureError: any = null;

    try {
      const refreshRes = await fetch(`${baseUrl}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refreshTokenToUse }),
      });
      if (refreshRes.status === 200) {
        const data = await refreshRes.json();
        const accessToken = data?.accessToken || data?.tokens?.accessToken;
        const refreshToken = data?.refreshToken ?? data?.tokens?.refreshToken;
        if (accessToken) {
          refreshedTokens = { accessToken, refreshToken };
        } else {
          failureError = this._createNetworkError(new Error('Respuesta de refresh inválida'));
        }
      } else if (
        refreshRes.status === 400 ||
        refreshRes.status === 401 ||
        refreshRes.status === 403
      ) {
        failureKind = 'session_expired';
      } else {
        failureError = this._createNetworkError(
          new Error(`Error temporal al renovar sesión (HTTP ${refreshRes.status})`)
        );
      }
    } catch (err: any) {
      // Error de red en refresh
      failureKind = 'network_error';
      failureError = this._createNetworkError(err);
    } finally {
      if (this._refreshGeneration === refreshGen) {
        this._refreshPromise = null;
        this._refreshGeneration = null;
      }
    }

    // Si la generación cambió mientras el refresh estaba en vuelo (logout o nuevo login),
    // ignoramos el resultado para no pisar ni limpiar la nueva sesión.
    if (this._authGeneration !== refreshGen) {
      return { ok: false, kind: 'session_expired' };
    }

    if (refreshedTokens?.accessToken) {
      this._applyRefreshedTokens(refreshedTokens.accessToken, refreshedTokens.refreshToken);
      return {
        ok: true,
        accessToken: refreshedTokens.accessToken,
        refreshToken: refreshedTokens.refreshToken,
      };
    }

    if (failureKind === 'session_expired') {
      this.clearAuth();
      if (typeof window !== 'undefined' && window.location) {
        try {
          window.location.href = '/login';
        } catch {
          // fallback en entornos donde location.href es de sólo lectura
        }
      }
      return { ok: false, kind: 'session_expired' };
    }

    return {
      ok: false,
      kind: 'network_error',
      error: failureError ?? this._createNetworkError(),
    };
  }

  static async getValidAccessToken(forceRefresh = false): Promise<string | null> {
    const currentGen = this._authGeneration;

    if (this._refreshPromise && this._refreshGeneration === currentGen) {
      const refreshed = await this._refreshPromise;
      if (this._authGeneration !== currentGen) {
        return null;
      }
      return refreshed.ok ? refreshed.accessToken : null;
    }

    if (!forceRefresh && this.token && !isJwtExpired(this.token)) {
      return this.token;
    }

    const currentRefreshToken = this.refreshToken;
    if (!currentRefreshToken) {
      return null;
    }

    const baseUrl = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:4000';
    this._refreshGeneration = currentGen;
    this._refreshPromise = this._performRefresh(baseUrl, currentGen, currentRefreshToken);

    const refreshed = await this._refreshPromise;
    if (this._authGeneration !== currentGen) {
      return null;
    }
    return refreshed.ok ? refreshed.accessToken : null;
  }

  private static async _readResponseData(res: any): Promise<any> {
    const isJson = res.headers?.get?.('content-type')?.includes('application/json');
    return isJson ? await res.json() : await res.text();
  }

  private static _parseErrorPayload(data: any): {
    message: string;
    code: string;
    details: any;
  } {
    const nestedError = data && typeof data === 'object' && 'error' in data ? data.error : null;
    const errObj =
      nestedError && typeof nestedError === 'object'
        ? nestedError
        : typeof data === 'object' && data !== null
          ? data
          : null;

    const message =
      errObj?.message ||
      (typeof nestedError === 'string' ? nestedError : null) ||
      (typeof data === 'object' && data !== null ? data.message : null) ||
      (typeof data === 'string' && data ? data : null) ||
      'Error en la petición';

    const code =
      errObj?.code ||
      (typeof data === 'object' && data !== null ? data.code : null) ||
      (typeof nestedError === 'string' ? nestedError : null) ||
      'UNKNOWN';

    const details =
      errObj?.details ??
      (typeof data === 'object' && data !== null ? data.details : undefined);

    return { message, code, details };
  }

  static async request(url: string, options: any = {}): Promise<any> {
    const baseUrl = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:4000';
    const fullUrl = url.startsWith('http') ? url : `${baseUrl}${url}`;

    const requestGeneration = ApiClient._authGeneration;
    const token = ApiClient.token;
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    try {
      const res = await fetch(fullUrl, { ...options, headers });
      let prefetched: { hasData: true; data: any } | { hasData: false } = { hasData: false };

      if (
        res.status === 401 &&
        !options._retried &&
        url !== '/v1/auth/refresh'
      ) {
        try {
          const inspectionTarget =
            typeof (res as any).clone === 'function' ? (res as any).clone() : res;
          const inspectedData = await ApiClient._readResponseData(inspectionTarget);
          prefetched = { hasData: true, data: inspectedData };
        } catch {
          prefetched = { hasData: false };
        }

        const inspectedCode = prefetched.hasData
          ? ApiClient._parseErrorPayload(prefetched.data).code
          : null;

        if (inspectedCode !== 'INVALID_CREDENTIALS') {
          // Si la sesión sigue en la misma generación y otra petición hermana ya rotó el accessToken,
          // reintentamos directamente con el nuevo token sin disparar otro refresh.
          if (
            ApiClient._authGeneration === requestGeneration &&
            ApiClient.token &&
            ApiClient.token !== token
          ) {
            return ApiClient.request(url, { ...options, _retried: true });
          }

          // Si seguimos en la misma generación y hay refreshToken disponible, coordinamos un único refresh.
          if (
            ApiClient._authGeneration === requestGeneration &&
            ApiClient.refreshToken
          ) {
            if (!ApiClient._refreshPromise || ApiClient._refreshGeneration !== requestGeneration) {
              ApiClient._refreshGeneration = requestGeneration;
              ApiClient._refreshPromise = ApiClient._performRefresh(
                baseUrl,
                requestGeneration,
                ApiClient.refreshToken
              );
            }

            const refreshedResult = await ApiClient._refreshPromise;

            if (ApiClient._authGeneration === requestGeneration) {
              if (refreshedResult.ok && refreshedResult.accessToken) {
                return ApiClient.request(url, { ...options, _retried: true });
              }

              if (!refreshedResult.ok && refreshedResult.kind === 'network_error') {
                throw refreshedResult.error ?? ApiClient._createNetworkError();
              }
            }

            throw ApiClient._createSessionExpiredError();
          }
        }
      }

      const data = prefetched.hasData
        ? prefetched.data
        : await ApiClient._readResponseData(res);

      if (!res.ok) {
        const { message, code, details } = ApiClient._parseErrorPayload(data);

        const error: any = new Error(message);
        error.status = res.status;
        error.code = code;
        error.data = data;
        if (details !== undefined) {
          error.details = details;
        }
        throw error;
      }

      return { status: res.status, data };
    } catch (err: any) {
      if (err.status || err.code === 'NETWORK_ERROR') throw err;
      throw ApiClient._createNetworkError(err);
    }
  }

  static async login(credentials: any): Promise<any> {
    const response = await this.request('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    if (response.status === 200 && response.data?.tokens?.accessToken) {
      this.token = response.data.tokens.accessToken;
      this.refreshToken = response.data.tokens.refreshToken ?? null;
      if (response.data?.user && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      }
    }
    return response;
  }

  static async register(data: any): Promise<any> {
    const response = await this.request('/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (response.status === 201) {
      if (response.data?.tokens?.accessToken) {
        this.token = response.data.tokens.accessToken;
      }
      if (response.data?.tokens?.refreshToken) {
        this.refreshToken = response.data.tokens.refreshToken;
      }
      if (response.data?.user && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      }
    }
    return response;
  }

  // TODO(U8): team methods live in src/lib/api/team.ts

  static clearAuth(): void {
    this.token = null;
    this.refreshToken = null;
    this._refreshPromise = null;
    this._refreshGeneration = null;
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(USER_KEY);
    }
  }
}

export const getValidAccessToken = (forceRefresh = false) => ApiClient.getValidAccessToken(forceRefresh);
