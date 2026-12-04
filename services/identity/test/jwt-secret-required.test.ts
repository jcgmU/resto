jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

describe('identity JWT_SECRET validation', () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }
  });

  it('throws an error mentioning JWT_SECRET when instantiating JwtTokenIssuer with missing env JWT_SECRET', () => {
    delete process.env.JWT_SECRET;
    expect(() => {
      jest.isolateModules(() => {
        const { JwtTokenIssuer } = require('../src/infrastructure/security/JwtTokenIssuer');
        new JwtTokenIssuer();
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when env JWT_SECRET is empty', () => {
    process.env.JWT_SECRET = '';
    expect(() => {
      jest.isolateModules(() => {
        const { JwtTokenIssuer } = require('../src/infrastructure/security/JwtTokenIssuer');
        new JwtTokenIssuer();
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when env JWT_SECRET is whitespace only', () => {
    process.env.JWT_SECRET = '   ';
    expect(() => {
      jest.isolateModules(() => {
        const { JwtTokenIssuer } = require('../src/infrastructure/security/JwtTokenIssuer');
        new JwtTokenIssuer();
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET when empty or whitespace string is passed to constructor', () => {
    process.env.JWT_SECRET = 'valid-env-secret';
    expect(() => {
      jest.isolateModules(() => {
        const { JwtTokenIssuer } = require('../src/infrastructure/security/JwtTokenIssuer');
        new JwtTokenIssuer('');
      });
    }).toThrow(/JWT_SECRET/);

    expect(() => {
      jest.isolateModules(() => {
        const { JwtTokenIssuer } = require('../src/infrastructure/security/JwtTokenIssuer');
        new JwtTokenIssuer('   ');
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('throws an error mentioning JWT_SECRET in createIdentityApp when JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;
    expect(() => {
      jest.isolateModules(() => {
        const { createIdentityApp } = require('../src/app');
        createIdentityApp({
          tenantRepo: {},
          userRepo: {},
          refreshTokenRepo: {},
        });
      });
    }).toThrow(/JWT_SECRET/);
  });

  it('instantiates JwtTokenIssuer when JWT_SECRET is defined', () => {
    process.env.JWT_SECRET = 'valid-identity-secret';
    jest.isolateModules(() => {
      const { JwtTokenIssuer } = require('../src/infrastructure/security/JwtTokenIssuer');
      const issuer = new JwtTokenIssuer();
      const token = issuer.issueAccessToken({ sub: 'u-1', tenantId: 't-1', role: 'ADMIN' });
      expect(typeof token).toBe('string');
      expect(token.length).toBeGreaterThan(0);
    });
  });
});
