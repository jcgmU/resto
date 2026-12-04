import http from 'http';

jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

describe('ordering JWT_SECRET validation', () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }
  });

  it('throws an error mentioning JWT_SECRET when config is loaded without JWT_SECRET', () => {
    delete process.env.JWT_SECRET;
    expect(() => {
      jest.isolateModules(() => {
        require('../src/config');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when env JWT_SECRET is empty', () => {
    process.env.JWT_SECRET = '';
    expect(() => {
      jest.isolateModules(() => {
        require('../src/config');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when env JWT_SECRET is whitespace only', () => {
    process.env.JWT_SECRET = '   ';
    expect(() => {
      jest.isolateModules(() => {
        require('../src/config');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('loads config when JWT_SECRET is defined', () => {
    process.env.JWT_SECRET = 'valid-ordering-secret';
    jest.isolateModules(() => {
      const { config } = require('../src/config');
      expect(config.jwtSecret).toBe('valid-ordering-secret');
    });
  });

  it('throws an error mentioning JWT_SECRET when SocketIoRealtimeEmitter receives empty jwtSecret', async () => {
    process.env.JWT_SECRET = 'valid-ordering-secret';
    const server = http.createServer();
    let emitter: any;
    try {
      expect(() => {
        jest.isolateModules(() => {
          const { SocketIoRealtimeEmitter } = require('../src/infrastructure/realtime/SocketIoRealtimeEmitter');
          emitter = new SocketIoRealtimeEmitter(server, '');
        });
      }).toThrow(/JWT_SECRET/);
    } finally {
      if (emitter) {
        await emitter.close();
      }
      server.close();
    }
  });

  it('throws an error mentioning JWT_SECRET when SocketIoRealtimeEmitter receives whitespace-only jwtSecret', async () => {
    process.env.JWT_SECRET = 'valid-ordering-secret';
    const server = http.createServer();
    let emitter: any;
    try {
      expect(() => {
        jest.isolateModules(() => {
          const { SocketIoRealtimeEmitter } = require('../src/infrastructure/realtime/SocketIoRealtimeEmitter');
          emitter = new SocketIoRealtimeEmitter(server, '   ');
        });
      }).toThrow(/JWT_SECRET/);
    } finally {
      if (emitter) {
        await emitter.close();
      }
      server.close();
    }
  });

  it('throws an error mentioning JWT_SECRET when SocketIoRealtimeEmitter receives undefined jwtSecret', async () => {
    process.env.JWT_SECRET = 'valid-ordering-secret';
    const server = http.createServer();
    let emitter: any;
    try {
      expect(() => {
        jest.isolateModules(() => {
          const { SocketIoRealtimeEmitter } = require('../src/infrastructure/realtime/SocketIoRealtimeEmitter');
          emitter = new SocketIoRealtimeEmitter(server, undefined);
        });
      }).toThrow(/JWT_SECRET/);
    } finally {
      if (emitter) {
        await emitter.close();
      }
      server.close();
    }
  });
});
