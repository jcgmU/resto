jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

describe('ordering RESTAURANT_TIMEZONE config validation', () => {
  const originalTz = process.env.RESTAURANT_TIMEZONE;
  const originalJwtSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-only-for-jest';
  });

  afterEach(() => {
    if (originalTz !== undefined) {
      process.env.RESTAURANT_TIMEZONE = originalTz;
    } else {
      delete process.env.RESTAURANT_TIMEZONE;
    }

    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }

    jest.resetModules();
  });

  it('uses America/Bogota as default restaurantTimezone when RESTAURANT_TIMEZONE is unset', () => {
    delete process.env.RESTAURANT_TIMEZONE;
    jest.isolateModules(() => {
      const { config } = require('../../src/config');
      expect(config.restaurantTimezone).toBe('America/Bogota');
    });
  });

  it('accepts a valid IANA timezone in RESTAURANT_TIMEZONE', () => {
    process.env.RESTAURANT_TIMEZONE = 'America/Mexico_City';
    jest.isolateModules(() => {
      const { config } = require('../../src/config');
      expect(config.restaurantTimezone).toBe('America/Mexico_City');
    });
  });

  it('throws an Error naming RESTAURANT_TIMEZONE for Mars/Olympus', () => {
    process.env.RESTAURANT_TIMEZONE = 'Mars/Olympus';
    expect(() => {
      jest.isolateModules(() => {
        require('../../src/config');
      });
    }).toThrow(/RESTAURANT_TIMEZONE/);
  });

  it('throws an Error naming RESTAURANT_TIMEZONE when RESTAURANT_TIMEZONE is whitespace only', () => {
    process.env.RESTAURANT_TIMEZONE = '   ';
    expect(() => {
      jest.isolateModules(() => {
        require('../../src/config');
      });
    }).toThrow(/RESTAURANT_TIMEZONE/);
  });
});
