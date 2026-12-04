jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

describe('session JWT_SECRET validation', () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }
  });

  it('throws an error mentioning JWT_SECRET when JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;
    expect(() => {
      jest.isolateModules(() => {
        require('../src/config');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when JWT_SECRET is empty', () => {
    process.env.JWT_SECRET = '';
    expect(() => {
      jest.isolateModules(() => {
        require('../src/config');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when JWT_SECRET is whitespace only', () => {
    process.env.JWT_SECRET = '   ';
    expect(() => {
      jest.isolateModules(() => {
        require('../src/config');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('loads config when JWT_SECRET is defined', () => {
    process.env.JWT_SECRET = 'valid-session-secret';
    jest.isolateModules(() => {
      const { config } = require('../src/config');
      expect(config.JWT_SECRET).toBe('valid-session-secret');
    });
  });

  it('throws an error mentioning JWT_SECRET when JwtGuestTokenIssuer has no secret or whitespace secret', () => {
    delete process.env.JWT_SECRET;
    expect(() => {
      jest.isolateModules(() => {
        const { JwtGuestTokenIssuer } = require('../src/infrastructure/security/JwtGuestTokenIssuer');
        new JwtGuestTokenIssuer();
      });
    }).toThrow(/JWT_SECRET/);

    process.env.JWT_SECRET = 'valid-session-secret';
    expect(() => {
      jest.isolateModules(() => {
        const { JwtGuestTokenIssuer } = require('../src/infrastructure/security/JwtGuestTokenIssuer');
        new JwtGuestTokenIssuer('');
      });
    }).toThrow(/JWT_SECRET/);

    expect(() => {
      jest.isolateModules(() => {
        const { JwtGuestTokenIssuer } = require('../src/infrastructure/security/JwtGuestTokenIssuer');
        new JwtGuestTokenIssuer('   ');
      });
    }).toThrow(/JWT_SECRET/);
  });
});
