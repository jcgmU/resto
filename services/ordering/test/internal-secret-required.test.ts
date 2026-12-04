jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

const EXPECTED_ERROR =
  'INTERNAL_SHARED_SECRET environment variable is required and cannot be empty. Set INTERNAL_SHARED_SECRET in your environment or .env file (see README).';

describe('ordering INTERNAL_SHARED_SECRET validation', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalInternalSecret = process.env.INTERNAL_SHARED_SECRET;

  afterEach(() => {
    if (originalNodeEnv !== undefined) {
      process.env.NODE_ENV = originalNodeEnv;
    } else {
      delete process.env.NODE_ENV;
    }

    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }

    if (originalInternalSecret !== undefined) {
      process.env.INTERNAL_SHARED_SECRET = originalInternalSecret;
    } else {
      delete process.env.INTERNAL_SHARED_SECRET;
    }

    jest.resetModules();
    jest.restoreAllMocks();
  });

  describe('requireInternalSharedSecret', () => {
    it('throws when INTERNAL_SHARED_SECRET is missing', () => {
      delete process.env.INTERNAL_SHARED_SECRET;
      jest.isolateModules(() => {
        const { requireInternalSharedSecret } = require('../src/config/requireInternalSharedSecret');
        expect(() => requireInternalSharedSecret()).toThrow(EXPECTED_ERROR);
      });
    });

    it('throws when INTERNAL_SHARED_SECRET is empty', () => {
      process.env.INTERNAL_SHARED_SECRET = '';
      jest.isolateModules(() => {
        const { requireInternalSharedSecret } = require('../src/config/requireInternalSharedSecret');
        expect(() => requireInternalSharedSecret()).toThrow(EXPECTED_ERROR);
      });
    });

    it('throws when INTERNAL_SHARED_SECRET is whitespace only', () => {
      process.env.INTERNAL_SHARED_SECRET = '   ';
      jest.isolateModules(() => {
        const { requireInternalSharedSecret } = require('../src/config/requireInternalSharedSecret');
        expect(() => requireInternalSharedSecret()).toThrow(EXPECTED_ERROR);
      });
    });

    it('returns the secret when INTERNAL_SHARED_SECRET is valid', () => {
      process.env.INTERNAL_SHARED_SECRET = 'valid-ordering-internal-secret';
      jest.isolateModules(() => {
        const { requireInternalSharedSecret } = require('../src/config/requireInternalSharedSecret');
        expect(requireInternalSharedSecret()).toBe('valid-ordering-internal-secret');
      });
    });
  });

  describe('src/index startup guard', () => {
    it('throws naming INTERNAL_SHARED_SECRET and does not call listen when NODE_ENV is not test and INTERNAL_SHARED_SECRET is missing', () => {
      process.env.NODE_ENV = 'development';
      process.env.JWT_SECRET = 'valid-ordering-jwt-secret';
      delete process.env.INTERNAL_SHARED_SECRET;

      const listen = jest.fn();
      const createServer = jest.fn(() => ({ listen }));
      const SocketIoRealtimeEmitter = jest.fn();
      const subscriberStart = jest.fn().mockResolvedValue(undefined);
      const RedisEventSubscriber = jest.fn(() => ({ start: subscriberStart }));
      const wireRealtimeEvents = jest.fn();

      expect(() => {
        jest.isolateModules(() => {
          jest.doMock('http', () => ({
            __esModule: true,
            default: { createServer },
            createServer,
          }));
          jest.doMock('../src/app', () => ({ createOrderingApp: jest.fn(() => ({})) }));
          jest.doMock('../src/infrastructure/realtime/SocketIoRealtimeEmitter', () => ({
            SocketIoRealtimeEmitter,
          }));
          jest.doMock('../src/infrastructure/events/RedisEventSubscriber', () => ({
            RedisEventSubscriber,
          }));
          jest.doMock('../src/infrastructure/realtime/realtimeWiring', () => ({
            wireRealtimeEvents,
          }));
          require('../src/index');
        });
      }).toThrow(/INTERNAL_SHARED_SECRET/);

      expect(createServer).not.toHaveBeenCalled();
      expect(SocketIoRealtimeEmitter).not.toHaveBeenCalled();
      expect(RedisEventSubscriber).not.toHaveBeenCalled();
      expect(wireRealtimeEvents).not.toHaveBeenCalled();
      expect(listen).not.toHaveBeenCalled();
    });

    it('throws naming INTERNAL_SHARED_SECRET and does not call listen when NODE_ENV is not test and INTERNAL_SHARED_SECRET is whitespace only', () => {
      process.env.NODE_ENV = 'development';
      process.env.JWT_SECRET = 'valid-ordering-jwt-secret';
      process.env.INTERNAL_SHARED_SECRET = '   ';

      const listen = jest.fn();
      const createServer = jest.fn(() => ({ listen }));
      const SocketIoRealtimeEmitter = jest.fn();
      const subscriberStart = jest.fn().mockResolvedValue(undefined);
      const RedisEventSubscriber = jest.fn(() => ({ start: subscriberStart }));
      const wireRealtimeEvents = jest.fn();

      expect(() => {
        jest.isolateModules(() => {
          jest.doMock('http', () => ({
            __esModule: true,
            default: { createServer },
            createServer,
          }));
          jest.doMock('../src/app', () => ({ createOrderingApp: jest.fn(() => ({})) }));
          jest.doMock('../src/infrastructure/realtime/SocketIoRealtimeEmitter', () => ({
            SocketIoRealtimeEmitter,
          }));
          jest.doMock('../src/infrastructure/events/RedisEventSubscriber', () => ({
            RedisEventSubscriber,
          }));
          jest.doMock('../src/infrastructure/realtime/realtimeWiring', () => ({
            wireRealtimeEvents,
          }));
          require('../src/index');
        });
      }).toThrow(/INTERNAL_SHARED_SECRET/);

      expect(createServer).not.toHaveBeenCalled();
      expect(SocketIoRealtimeEmitter).not.toHaveBeenCalled();
      expect(RedisEventSubscriber).not.toHaveBeenCalled();
      expect(wireRealtimeEvents).not.toHaveBeenCalled();
      expect(listen).not.toHaveBeenCalled();
    });

    it('does not throw or call listen when imported in test mode without INTERNAL_SHARED_SECRET', () => {
      process.env.NODE_ENV = 'test';
      process.env.JWT_SECRET = 'valid-ordering-jwt-secret';
      delete process.env.INTERNAL_SHARED_SECRET;

      const listen = jest.fn();
      const createServer = jest.fn(() => ({ listen }));
      const SocketIoRealtimeEmitter = jest.fn();
      const subscriberStart = jest.fn().mockResolvedValue(undefined);
      const RedisEventSubscriber = jest.fn(() => ({ start: subscriberStart }));
      const wireRealtimeEvents = jest.fn();

      expect(() => {
        jest.isolateModules(() => {
          jest.doMock('http', () => ({
            __esModule: true,
            default: { createServer },
            createServer,
          }));
          jest.doMock('../src/app', () => ({ createOrderingApp: jest.fn(() => ({})) }));
          jest.doMock('../src/infrastructure/realtime/SocketIoRealtimeEmitter', () => ({
            SocketIoRealtimeEmitter,
          }));
          jest.doMock('../src/infrastructure/events/RedisEventSubscriber', () => ({
            RedisEventSubscriber,
          }));
          jest.doMock('../src/infrastructure/realtime/realtimeWiring', () => ({
            wireRealtimeEvents,
          }));
          require('../src/index');
        });
      }).not.toThrow();

      expect(createServer).not.toHaveBeenCalled();
      expect(SocketIoRealtimeEmitter).not.toHaveBeenCalled();
      expect(RedisEventSubscriber).not.toHaveBeenCalled();
      expect(wireRealtimeEvents).not.toHaveBeenCalled();
      expect(listen).not.toHaveBeenCalled();
    });
  });
});
