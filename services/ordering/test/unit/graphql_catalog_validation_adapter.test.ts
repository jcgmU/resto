import http from 'http';
import { AddressInfo } from 'net';
import { GraphqlCatalogValidationAdapter } from '../../src/infrastructure/catalog/GraphqlCatalogValidationAdapter';
import { CatalogUnreachableError } from '../../src/domain/errors';

describe('S10 — GraphqlCatalogValidationAdapter destination mapping, x-internal-token & timeout', () => {
  let server: http.Server;
  let serverUrl: string;
  let lastHeaders: http.IncomingHttpHeaders = {};
  let mode: 'ok-bar' | 'ok-kitchen' | 'ok-null-cat' | 'hang' = 'ok-bar';

  const origSecret = process.env.INTERNAL_SHARED_SECRET;

  beforeAll((done) => {
    process.env.INTERNAL_SHARED_SECRET = 'catalog-secret-s10';
    server = http.createServer((req, res) => {
      lastHeaders = req.headers;
      if (mode === 'hang') {
        return; // hang intentionally to trigger AbortController timeout
      }

      const destination =
        mode === 'ok-bar' ? 'bar' : mode === 'ok-kitchen' ? 'kitchen' : undefined;

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: {
            product: {
              id: 'prod-1',
              name: mode === 'ok-bar' ? 'Margarita' : 'Tacos',
              price: 18,
              isAvailable: true,
              category:
                mode === 'ok-null-cat'
                  ? null
                  : {
                      id: 'cat-1',
                      destination,
                    },
              modifierGroups: [],
            },
          },
        })
      );
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      serverUrl = `http://127.0.0.1:${addr.port}/graphql`;
      done();
    });
  });

  afterAll((done) => {
    if (origSecret !== undefined) {
      process.env.INTERNAL_SHARED_SECRET = origSecret;
    } else {
      delete process.env.INTERNAL_SHARED_SECRET;
    }
    server.closeAllConnections?.();
    server.close(done);
  });

  test('mapea category.destination="bar" a ValidatedProduct.destination="bar" y envía x-internal-token', async () => {
    mode = 'ok-bar';
    const adapter = new GraphqlCatalogValidationAdapter(serverUrl, 1000);
    const products = await adapter.getOrderableProducts('tenant-s10', ['prod-1']);

    expect(products).toHaveLength(1);
    expect(products[0].destination).toBe('bar');
    expect(lastHeaders['x-tenant-id']).toBe('tenant-s10');
    expect(lastHeaders['x-internal-token']).toBe('catalog-secret-s10');
  });

  test('mapea category.destination="kitchen" o categoría ausente a "kitchen"', async () => {
    const adapter = new GraphqlCatalogValidationAdapter(serverUrl, 1000);

    mode = 'ok-kitchen';
    const kitchenProds = await adapter.getOrderableProducts('tenant-s10', ['prod-1']);
    expect(kitchenProds[0].destination).toBe('kitchen');

    mode = 'ok-null-cat';
    const fallbackProds = await adapter.getOrderableProducts('tenant-s10', ['prod-1']);
    expect(fallbackProds[0].destination).toBe('kitchen');
  });

  test('aborta por timeout y lanza CatalogUnreachableError', async () => {
    mode = 'hang';
    const adapter = new GraphqlCatalogValidationAdapter(serverUrl, 100);
    await expect(adapter.getOrderableProducts('tenant-s10', ['prod-1'])).rejects.toThrow(
      CatalogUnreachableError
    );
  });
});
