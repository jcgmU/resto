jest.mock('dotenv', () => ({ config: jest.fn(), default: { config: jest.fn() } }));

describe('catalog JWT_SECRET validation', () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }
  });

  it('exports check helper without starting server on import and rejects missing, empty, or whitespace JWT_SECRET', () => {
    delete process.env.JWT_SECRET;
    jest.isolateModules(() => {
      const createCatalogApp = jest.fn();
      jest.doMock('../src/app', () => ({ createCatalogApp }));

      const indexModule = require('../src/index');
      expect(createCatalogApp).not.toHaveBeenCalled();
      expect(typeof indexModule.requireJwtSecret).toBe('function');

      expect(() => indexModule.requireJwtSecret()).toThrow(/JWT_SECRET/);

      process.env.JWT_SECRET = '';
      expect(() => indexModule.requireJwtSecret()).toThrow(/JWT_SECRET/);

      process.env.JWT_SECRET = '   ';
      expect(() => indexModule.requireJwtSecret()).toThrow(/JWT_SECRET/);
    });
  });

  it('returns the secret when JWT_SECRET is defined', () => {
    process.env.JWT_SECRET = 'valid-catalog-secret';
    jest.isolateModules(() => {
      const createCatalogApp = jest.fn();
      jest.doMock('../src/app', () => ({ createCatalogApp }));

      const indexModule = require('../src/index');
      expect(createCatalogApp).not.toHaveBeenCalled();
      expect(indexModule.requireJwtSecret()).toBe('valid-catalog-secret');
    });
  });
});
