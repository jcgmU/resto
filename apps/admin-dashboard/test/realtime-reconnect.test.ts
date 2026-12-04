import { io } from 'socket.io-client';
import { ApiClient, getValidAccessToken } from '../src/lib/api';
import { connectOrdersSocket } from '../src/lib/realtime';

jest.mock('socket.io-client', () => ({
  io: jest.fn(),
}));

type EventHandler = (...args: any[]) => void;

interface MockSocket {
  nsp: string;
  active: boolean;
  connected: boolean;
  auth: any;
  on: jest.Mock;
  connect: jest.Mock;
  disconnect: jest.Mock;
  emitServerEvent: (event: string, ...args: any[]) => void;
  baseDisconnect: jest.Mock;
}

function createMockSocket(opts: any = {}): MockSocket {
  const listeners: Record<string, EventHandler[]> = {};
  const baseDisconnect = jest.fn(function (this: MockSocket) {
    this.active = false;
    this.connected = false;
    return this;
  });

  const mockSocket: MockSocket = {
    nsp: '/orders',
    active: true,
    connected: false,
    auth: opts.auth,
    baseDisconnect,
    on: jest.fn((event: string, handler: EventHandler) => {
      if (!listeners[event]) {
        listeners[event] = [];
      }
      listeners[event].push(handler);
      return mockSocket;
    }),
    connect: jest.fn(function (this: MockSocket) {
      this.active = true;
      return this;
    }),
    disconnect: baseDisconnect,
    emitServerEvent: (event: string, ...args: any[]) => {
      for (const handler of listeners[event] || []) {
        handler(...args);
      }
    },
  };

  return mockSocket;
}

describe('U3 — Realtime Socket Reconnect & Refresh Error Handling', () => {
  const originalFetch = global.fetch;
  const originalLocation = window.location;
  let lastCreatedSocket: MockSocket | null = null;
  let lastIoOptions: any = null;

  const mockJsonResponse = (status: number, body: any) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => JSON.stringify(body),
  });

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    ApiClient.clearAuth();
    lastCreatedSocket = null;
    lastIoOptions = null;

    (io as jest.Mock).mockReset();
    (io as jest.Mock).mockImplementation((_url: string, opts: any) => {
      lastIoOptions = opts;
      lastCreatedSocket = createMockSocket(opts);
      return lastCreatedSocket;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    global.fetch = originalFetch;
    localStorage.clear();
    ApiClient.clearAuth();
    try {
      (window as any).location = originalLocation;
    } catch {
      // jsdom fallback
    }
  });

  describe('P1: auth(cb) dinamico con getValidAccessToken y forceRefresh tras UNAUTHORIZED', () => {
    it('usa auth como funcion (cb) y solicita getValidAccessToken() en cada intento de conexion', async () => {
      const tokenSpy = jest
        .spyOn(ApiClient, 'getValidAccessToken')
        .mockResolvedValueOnce('fresh-token-1')
        .mockResolvedValueOnce('fresh-token-2');

      const socket = connectOrdersSocket('initial-token', 'http://localhost:4000');

      expect(typeof lastIoOptions?.auth).toBe('function');
      expect(typeof (socket as any).auth).toBe('function');

      const cb1 = jest.fn();
      await (socket as any).auth(cb1);
      expect(tokenSpy).toHaveBeenNthCalledWith(1, false);
      expect(cb1).toHaveBeenCalledWith({ token: 'fresh-token-1' });

      const cb2 = jest.fn();
      await (socket as any).auth(cb2);
      expect(tokenSpy).toHaveBeenNthCalledWith(2, false);
      expect(cb2).toHaveBeenCalledWith({ token: 'fresh-token-2' });
    });

    it('fuerza getValidAccessToken(true) en el siguiente intento tras connect_error con mensaje UNAUTHORIZED', async () => {
      const tokenSpy = jest
        .spyOn(ApiClient, 'getValidAccessToken')
        .mockResolvedValueOnce('forced-token')
        .mockResolvedValueOnce('normal-token');

      const socket = connectOrdersSocket('initial-token');
      expect(typeof (socket as any).auth).toBe('function');

      lastCreatedSocket!.active = false;
      lastCreatedSocket!.emitServerEvent('connect_error', new Error('Authentication failed: UNAUTHORIZED'));

      const cbAfterUnauth = jest.fn();
      await (socket as any).auth(cbAfterUnauth);
      expect(tokenSpy).toHaveBeenNthCalledWith(1, true);
      expect(cbAfterUnauth).toHaveBeenCalledWith({ token: 'forced-token' });

      const cbSubsequent = jest.fn();
      await (socket as any).auth(cbSubsequent);
      expect(tokenSpy).toHaveBeenNthCalledWith(2, false);
      expect(cbSubsequent).toHaveBeenCalledWith({ token: 'normal-token' });
    });

    it('usa el token inicial como respaldo si getValidAccessToken devuelve null o falla', async () => {
      jest
        .spyOn(ApiClient, 'getValidAccessToken')
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('unexpected failure'));

      const socket = connectOrdersSocket('fallback-initial-token');
      expect(typeof (socket as any).auth).toBe('function');

      const cbNull = jest.fn();
      await (socket as any).auth(cbNull);
      expect(cbNull).toHaveBeenCalledWith({ token: 'fallback-initial-token' });

      const cbReject = jest.fn();
      await (socket as any).auth(cbReject);
      expect(cbReject).toHaveBeenCalledWith({ token: 'fallback-initial-token' });
    });
  });

  describe('P2: reconexion automatica tras io server disconnect y connect_error con active === false', () => {
    it('programa socket.connect() entre 0 y 1000ms tras disconnect con motivo "io server disconnect"', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      connectOrdersSocket('token-1');

      lastCreatedSocket!.emitServerEvent('disconnect', 'io server disconnect');

      jest.advanceTimersByTime(499);
      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);
      expect(lastCreatedSocket!.connect).toHaveBeenCalledTimes(1);
    });

    it('no programa socket.connect() manual para otros motivos de disconnect como "transport close"', () => {
      connectOrdersSocket('token-1');

      lastCreatedSocket!.emitServerEvent('disconnect', 'transport close');
      jest.advanceTimersByTime(10000);

      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();
    });

    it('programa socket.connect() entre 2000 y 5000ms tras connect_error con socket.active === false', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      connectOrdersSocket('token-1');

      lastCreatedSocket!.active = false;
      lastCreatedSocket!.emitServerEvent('connect_error', new Error('UNAUTHORIZED'));

      jest.advanceTimersByTime(3499);
      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);
      expect(lastCreatedSocket!.connect).toHaveBeenCalledTimes(1);
    });

    it('no programa socket.connect() extra si connect_error ocurre con socket.active === true', () => {
      connectOrdersSocket('token-1');

      lastCreatedSocket!.active = true;
      lastCreatedSocket!.emitServerEvent('connect_error', new Error('xhr poll error'));

      jest.advanceTimersByTime(10000);
      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();
    });

    it('limpia cualquier timer de reconexion pendiente cuando se emite connect', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      connectOrdersSocket('token-1');

      lastCreatedSocket!.active = false;
      lastCreatedSocket!.emitServerEvent('connect_error', new Error('UNAUTHORIZED'));
      expect(jest.getTimerCount()).toBe(1);

      jest.advanceTimersByTime(1000);
      lastCreatedSocket!.emitServerEvent('connect');
      expect(jest.getTimerCount()).toBe(0);

      jest.advanceTimersByTime(10000);
      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();
    });
  });

  describe('P3: socket.disconnect() cancela reintentos y evita reconexiones automaticas', () => {
    it('cancela reintento pendiente tras io server disconnect y mantiene retorno this', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      const socket = connectOrdersSocket('token-1');

      lastCreatedSocket!.emitServerEvent('disconnect', 'io server disconnect');
      expect(jest.getTimerCount()).toBe(1);
      jest.advanceTimersByTime(200);

      const returnValue = socket.disconnect();
      expect(returnValue).toBe(socket);
      expect(lastCreatedSocket!.baseDisconnect).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);

      jest.advanceTimersByTime(10000);
      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();
    });

    it('cancela reintento pendiente tras connect_error y ignora eventos posteriores al cierre manual', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      const socket = connectOrdersSocket('token-1');

      lastCreatedSocket!.active = false;
      lastCreatedSocket!.emitServerEvent('connect_error', new Error('UNAUTHORIZED'));
      expect(jest.getTimerCount()).toBe(1);
      jest.advanceTimersByTime(1000);

      socket.disconnect();
      expect(jest.getTimerCount()).toBe(0);

      lastCreatedSocket!.emitServerEvent('disconnect', 'io server disconnect');
      lastCreatedSocket!.emitServerEvent('connect_error', new Error('UNAUTHORIZED'));
      expect(jest.getTimerCount()).toBe(0);

      jest.advanceTimersByTime(10000);
      expect(lastCreatedSocket!.connect).not.toHaveBeenCalled();
    });
  });

  describe('P4: fallo de red o HTTP 503 al renovar conserva la sesion y lanza NETWORK_ERROR', () => {
    const setupLocationMock = () => {
      const locationMock = {
        href: 'http://localhost/kds',
        pathname: '/kds',
      };
      try {
        delete (window as any).location;
        (window as any).location = locationMock;
      } catch {
        // jsdom fallback
      }
      return locationMock;
    };

    it('ante fallo de red (fetch rejects) en /v1/auth/refresh conserva tokens, no redirige y rechaza con NETWORK_ERROR', async () => {
      jest.useRealTimers();
      ApiClient.token = 'expired-access-token';
      ApiClient.refreshToken = 'valid-refresh-token';
      localStorage.setItem('resto_user', JSON.stringify({ id: 'u1', role: 'ADMIN' }));
      const locationMock = setupLocationMock();

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockJsonResponse(401, { code: 'UNAUTHORIZED', message: 'Expired' }))
        .mockRejectedValueOnce(new TypeError('Failed to fetch')) as any;

      let thrownError: any = null;
      try {
        await ApiClient.request('/v1/orders');
      } catch (err) {
        thrownError = err;
      }

      expect(thrownError).toBeDefined();
      expect(thrownError.code).toBe('NETWORK_ERROR');
      expect(thrownError.code).not.toBe('SESSION_EXPIRED');

      expect(ApiClient.token).toBe('expired-access-token');
      expect(ApiClient.refreshToken).toBe('valid-refresh-token');
      expect(localStorage.getItem('resto_access_token')).toBe('expired-access-token');
      expect(localStorage.getItem('resto_refresh_token')).toBe('valid-refresh-token');
      expect(localStorage.getItem('resto_user')).not.toBeNull();
      expect(locationMock.href).toBe('http://localhost/kds');
    });

    it.each([500, 502, 503])(
      'ante HTTP %i en /v1/auth/refresh conserva tokens, no redirige y rechaza con NETWORK_ERROR',
      async (status) => {
        jest.useRealTimers();
        ApiClient.token = 'expired-access-token';
        ApiClient.refreshToken = 'valid-refresh-token';
        localStorage.setItem('resto_user', JSON.stringify({ id: 'u1', role: 'ADMIN' }));
        const locationMock = setupLocationMock();

        global.fetch = jest
          .fn()
          .mockResolvedValueOnce(mockJsonResponse(401, { code: 'UNAUTHORIZED', message: 'Expired' }))
          .mockResolvedValueOnce(mockJsonResponse(status, { message: 'Temporary error' })) as any;

        let thrownError: any = null;
        try {
          await ApiClient.request('/v1/orders');
        } catch (err) {
          thrownError = err;
        }

        expect(thrownError).toBeDefined();
        expect(thrownError.code).toBe('NETWORK_ERROR');
        expect(thrownError.code).not.toBe('SESSION_EXPIRED');

        expect(ApiClient.token).toBe('expired-access-token');
        expect(ApiClient.refreshToken).toBe('valid-refresh-token');
        expect(localStorage.getItem('resto_access_token')).toBe('expired-access-token');
        expect(localStorage.getItem('resto_refresh_token')).toBe('valid-refresh-token');
        expect(localStorage.getItem('resto_user')).not.toBeNull();
        expect(locationMock.href).toBe('http://localhost/kds');
      }
    );

    it('getValidAccessToken(true) tampoco borra la sesion ante fallo de red o HTTP 503', async () => {
      jest.useRealTimers();
      ApiClient.token = 'stored-access-token';
      ApiClient.refreshToken = 'stored-refresh-token';
      const locationMock = setupLocationMock();

      global.fetch = jest
        .fn()
        .mockRejectedValueOnce(new TypeError('Network down'))
        .mockResolvedValueOnce(mockJsonResponse(503, { message: 'Service Unavailable' })) as any;

      const tokenAfterNetErr = await getValidAccessToken(true);
      expect(tokenAfterNetErr).toBeNull();
      expect(ApiClient.token).toBe('stored-access-token');
      expect(ApiClient.refreshToken).toBe('stored-refresh-token');
      expect(localStorage.getItem('resto_access_token')).toBe('stored-access-token');
      expect(localStorage.getItem('resto_refresh_token')).toBe('stored-refresh-token');
      expect(locationMock.href).toBe('http://localhost/kds');

      const tokenAfter503 = await getValidAccessToken(true);
      expect(tokenAfter503).toBeNull();
      expect(ApiClient.token).toBe('stored-access-token');
      expect(ApiClient.refreshToken).toBe('stored-refresh-token');
      expect(localStorage.getItem('resto_access_token')).toBe('stored-access-token');
      expect(localStorage.getItem('resto_refresh_token')).toBe('stored-refresh-token');
      expect(locationMock.href).toBe('http://localhost/kds');
    });
  });

  describe('P5: HTTP 400, 401 y 403 al renovar cierran la sesion y redirigen a /login', () => {
    it.each([400, 401, 403])(
      'ante HTTP %i en /v1/auth/refresh limpia sesion, redirige a /login y rechaza con SESSION_EXPIRED',
      async (status) => {
        jest.useRealTimers();
        ApiClient.token = 'expired-access-token';
        ApiClient.refreshToken = 'invalid-refresh-token';
        localStorage.setItem('resto_user', JSON.stringify({ id: 'u1', role: 'ADMIN' }));

        const locationMock = {
          href: 'http://localhost/kds',
          pathname: '/kds',
        };
        try {
          delete (window as any).location;
          (window as any).location = locationMock;
        } catch {
          // jsdom fallback
        }

        global.fetch = jest
          .fn()
          .mockResolvedValueOnce(mockJsonResponse(401, { code: 'UNAUTHORIZED', message: 'Expired' }))
          .mockResolvedValueOnce(mockJsonResponse(status, { code: 'INVALID_REFRESH', message: 'Rejected' })) as any;

        let thrownError: any = null;
        try {
          await ApiClient.request('/v1/orders');
        } catch (err) {
          thrownError = err;
        }

        expect(thrownError).toBeDefined();
        expect(thrownError.status).toBe(401);
        expect(thrownError.code).toBe('SESSION_EXPIRED');

        expect(ApiClient.token).toBeNull();
        expect(ApiClient.refreshToken).toBeNull();
        expect(localStorage.getItem('resto_access_token')).toBeNull();
        expect(localStorage.getItem('resto_refresh_token')).toBeNull();
        expect(localStorage.getItem('resto_user')).toBeNull();
        expect(locationMock.href).toBe('/login');
      }
    );
  });
});
