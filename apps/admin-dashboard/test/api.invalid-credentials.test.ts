import { ApiClient } from '../src/lib/api';

describe('ApiClient - 401 INVALID_CREDENTIALS no dispara refresh ni cierra sesión (Test B)', () => {
  const originalFetch = global.fetch;
  const originalLocation = window.location;
  let locationMock: { href: string; pathname: string };

  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    locationMock = {
      href: 'http://localhost/panel/ajustes',
      pathname: '/panel/ajustes',
    };
    try {
      delete (window as any).location;
      (window as any).location = locationMock;
    } catch {
      // jsdom fallback
    }
  });

  afterEach(() => {
    global.fetch = originalFetch;
    localStorage.clear();
    ApiClient.clearAuth();
    try {
      (window as any).location = originalLocation;
    } catch {
      // jsdom fallback
    }
  });

  const mockSingleUseStreamResponse = (status: number, body: any) => {
    const createInstance = (): any => {
      let consumed = false;
      return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => 'application/json' },
        clone: () => createInstance(),
        json: async () => {
          if (consumed) {
            throw new TypeError('Body is unusable: body already read');
          }
          consumed = true;
          return body;
        },
        text: async () => {
          if (consumed) {
            throw new TypeError('Body is unusable: body already read');
          }
          consumed = true;
          return JSON.stringify(body);
        },
      };
    };
    return createInstance();
  };

  const mockPlainJsonResponse = (status: number, body: any) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => JSON.stringify(body),
  });

  it('ante 401 con { error: { code: INVALID_CREDENTIALS, message } } en POST /v1/auth/change-password no llama a /v1/auth/refresh, conserva tokens y rechaza con el mensaje del servidor', async () => {
    ApiClient.token = 'valid-access-token';
    ApiClient.refreshToken = 'valid-refresh-token';
    localStorage.setItem('resto_user', JSON.stringify({ id: 'u1', role: 'ADMIN' }));

    const fetchMock = jest.fn(async (url: string) => {
      const urlStr = String(url);
      if (urlStr.includes('/v1/auth/refresh')) {
        return mockSingleUseStreamResponse(200, {
          accessToken: 'should-not-refresh-access',
          refreshToken: 'should-not-refresh-token',
        });
      }
      return mockSingleUseStreamResponse(401, {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Contraseña actual incorrecta',
        },
      });
    });

    global.fetch = fetchMock as any;

    let thrownError: any = null;
    try {
      await ApiClient.request('/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'wrong-password',
          newPassword: 'new-password-123',
        }),
      });
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeInstanceOf(Error);
    expect(thrownError.status).toBe(401);
    expect(thrownError.code).toBe('INVALID_CREDENTIALS');
    expect(thrownError.message).toBe('Contraseña actual incorrecta');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const refreshCalls = fetchMock.mock.calls.filter(([calledUrl]) =>
      String(calledUrl).includes('/v1/auth/refresh')
    );
    expect(refreshCalls).toHaveLength(0);

    expect(ApiClient.token).toBe('valid-access-token');
    expect(ApiClient.refreshToken).toBe('valid-refresh-token');
    expect(localStorage.getItem('resto_access_token')).toBe('valid-access-token');
    expect(localStorage.getItem('resto_refresh_token')).toBe('valid-refresh-token');
    expect(localStorage.getItem('resto_user')).not.toBeNull();
    expect(locationMock.href).toBe('http://localhost/panel/ajustes');
  });

  it('ante 401 con { code: INVALID_CREDENTIALS, message } (forma plana y sin clone()) tampoco llama a /v1/auth/refresh ni limpia la sesión', async () => {
    ApiClient.token = 'valid-access-token';
    ApiClient.refreshToken = 'valid-refresh-token';

    const fetchMock = jest.fn(async (url: string) => {
      if (String(url).includes('/v1/auth/refresh')) {
        return mockPlainJsonResponse(200, {
          accessToken: 'should-not-refresh-access',
          refreshToken: 'should-not-refresh-token',
        });
      }
      return mockPlainJsonResponse(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Contraseña actual incorrecta',
      });
    });

    global.fetch = fetchMock as any;

    let thrownError: any = null;
    try {
      await ApiClient.request('/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'wrong-password',
          newPassword: 'new-password-123',
        }),
      });
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeInstanceOf(Error);
    expect(thrownError.status).toBe(401);
    expect(thrownError.code).toBe('INVALID_CREDENTIALS');
    expect(thrownError.message).toBe('Contraseña actual incorrecta');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(ApiClient.token).toBe('valid-access-token');
    expect(ApiClient.refreshToken).toBe('valid-refresh-token');
    expect(localStorage.getItem('resto_access_token')).toBe('valid-access-token');
    expect(localStorage.getItem('resto_refresh_token')).toBe('valid-refresh-token');
  });

  it('ante 401 por token expirado (sin INVALID_CREDENTIALS) sigue llamando a /v1/auth/refresh y reintenta la petición', async () => {
    ApiClient.token = 'expired-access-token';
    ApiClient.refreshToken = 'valid-refresh-token';

    const fetchMock = jest.fn(async (url: string, opts: any = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/v1/auth/refresh')) {
        return mockSingleUseStreamResponse(200, {
          accessToken: 'fresh-access-token',
          refreshToken: 'fresh-refresh-token',
        });
      }
      if (opts.headers?.Authorization === 'Bearer fresh-access-token') {
        return mockSingleUseStreamResponse(200, { message: 'Contraseña actualizada exitosamente' });
      }
      return mockSingleUseStreamResponse(401, {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Token expirado',
        },
      });
    });

    global.fetch = fetchMock as any;

    const res = await ApiClient.request('/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: 'correct-password',
        newPassword: 'new-password-123',
      }),
    });

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ message: 'Contraseña actualizada exitosamente' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/v1/auth/refresh');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer fresh-access-token');
    expect(ApiClient.token).toBe('fresh-access-token');
    expect(ApiClient.refreshToken).toBe('fresh-refresh-token');
  });
});
