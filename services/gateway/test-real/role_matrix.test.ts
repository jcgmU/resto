import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';

const bcrypt = require('../../identity/node_modules/bcryptjs');

type MatrixRole =
  | 'ADMIN'
  | 'MANAGER'
  | 'STAFF'
  | 'WAITER'
  | 'CASHIER'
  | 'MONITOR'
  | 'CUSTOMER'
  | 'GUEST';

const ALL_ROLES: MatrixRole[] = [
  'ADMIN',
  'MANAGER',
  'STAFF',
  'WAITER',
  'CASHIER',
  'MONITOR',
  'CUSTOMER',
  'GUEST',
];

function deriveRedisUrl(baseUrl: string, dbIndex: number): string {
  try {
    const parsed = new URL(baseUrl);
    parsed.pathname = `/${dbIndex}`;
    return parsed.toString();
  } catch {
    return `redis://localhost:6379/${dbIndex}`;
  }
}

function listenDelegateServer(
  getApp: () => any
): Promise<{ server: http.Server; url: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const appFn = getApp();
      if (!appFn) {
        res.statusCode = 503;
        res.end('Not initialized');
        return;
      }
      appFn(req, res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function closeHttpServer(server: http.Server | undefined): Promise<void> {
  if (!server) return;
  if (typeof (server as any).closeAllConnections === 'function') {
    (server as any).closeAllConnections();
  }
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

describe('I8: Real End-to-End Route x Role Matrix (No Nock, Ephemeral Postgres + Redis)', () => {
  const jwtSecret = process.env.JWT_SECRET || 'super-secret-jwt-key-hardening-test';
  const internalSecret =
    process.env.INTERNAL_SHARED_SECRET || 'super-secret-internal-key-hardening-test';

  const identityDbUrl =
    process.env.IDENTITY_DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/resto_identity_test?schema=public';
  const catalogDbUrl =
    process.env.CATALOG_DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/resto_catalog_test?schema=public';
  const orderingDbUrl =
    process.env.ORDERING_DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/resto_ordering_test?schema=public';
  const baseRedisUrl = process.env.SESSION_REDIS_URL || process.env.REDIS_URL || 'redis://localhost:6379/2';
  const sessionRedisUrl = deriveRedisUrl(baseRedisUrl, 4);
  const orderingRedisUrl = deriveRedisUrl(baseRedisUrl, 5);

  const origEnv: Record<string, string | undefined> = {
    JWT_SECRET: process.env.JWT_SECRET,
    INTERNAL_SHARED_SECRET: process.env.INTERNAL_SHARED_SECRET,
    IDENTITY_DATABASE_URL: process.env.IDENTITY_DATABASE_URL,
    CATALOG_DATABASE_URL: process.env.CATALOG_DATABASE_URL,
    ORDERING_DATABASE_URL: process.env.ORDERING_DATABASE_URL,
    REDIS_URL: process.env.REDIS_URL,
    IDENTITY_INTERNAL_URL: process.env.IDENTITY_INTERNAL_URL,
    CATALOG_INTERNAL_URL: process.env.CATALOG_INTERNAL_URL,
    SESSION_INTERNAL_URL: process.env.SESSION_INTERNAL_URL,
    ORDERING_INTERNAL_URL: process.env.ORDERING_INTERNAL_URL,
    IDENTITY_SERVICE_URL: process.env.IDENTITY_SERVICE_URL,
    CATALOG_SERVICE_URL: process.env.CATALOG_SERVICE_URL,
    SESSION_SERVICE_URL: process.env.SESSION_SERVICE_URL,
    ORDERING_SERVICE_URL: process.env.ORDERING_SERVICE_URL,
    NODE_ENV: process.env.NODE_ENV,
  };

  let identityServer: http.Server;
  let catalogServer: http.Server;
  let sessionServer: http.Server;
  let orderingServer: http.Server;
  let gatewayServer: http.Server;

  let identityApp: any;
  let catalogApp: any;
  let sessionApp: any;
  let orderingApp: any;
  let gatewayApp: any;
  let gatewayUrl: string;

  let identityPrisma: any;
  let catalogPrisma: any;
  let orderingPrisma: any;
  let sessionRedis: any;
  let orderingRedis: any;
  let uploadDir: string;

  let tenantId: string;
  let tenantSlug: string;
  let tokens: Record<MatrixRole, string>;
  let userIds: Record<Exclude<MatrixRole, 'GUEST'>, string>;
  let adminRefreshToken: string;
  let categoryId: string;
  let productId: string;
  let modifierGroupId: string;
  let zoneId: string;
  let primaryTableId: string;
  let primaryTableQr: string;
  let secondaryTableId: string;
  let guestSessionId: string;
  let otherSessionId: string;

  const staffPassword = 'MatrixPassword123!';
  const createdUserEmails: string[] = [];

  function gwRequest(
    method: 'get' | 'post' | 'patch' | 'put' | 'delete',
    urlPath: string,
    role?: MatrixRole,
    extraHeaders: Record<string, string | undefined> = {}
  ) {
    const req = request(gatewayUrl)[method](urlPath);
    if (role) {
      req.set('Authorization', `Bearer ${tokens[role]}`);
    }
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined) {
        req.set(k, v);
      }
    }
    return req;
  }

  async function seedUserAndLogin(role: 'MANAGER' | 'STAFF' | 'WAITER' | 'CASHIER' | 'MONITOR'): Promise<void> {
    const email = `matrix-${role.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 10000)}@resto.test`;
    createdUserEmails.push(email);

    const createRes = await request(gatewayUrl)
      .post('/v1/identity/users')
      .set('Authorization', `Bearer ${tokens.ADMIN}`)
      .send({
        email,
        displayName: `Matrix ${role}`,
        password: staffPassword,
        role,
        ...(role === 'MONITOR' ? { monitorKind: 'kitchen' } : {}),
      });
    if (createRes.status !== 201) {
      throw new Error(`Failed creating ${role} user: ${createRes.status} ${JSON.stringify(createRes.body)}`);
    }
    userIds[role] = createRes.body.id;

    const loginRes = await request(gatewayUrl)
      .post('/v1/auth/login')
      .send({ email, password: staffPassword, tenantSlug });
    if (loginRes.status !== 200) {
      throw new Error(`Failed login for ${role}: ${loginRes.status} ${JSON.stringify(loginRes.body)}`);
    }
    tokens[role] = loginRes.body.tokens.accessToken;
  }

  async function ensureActiveTableAndSession(labelPrefix: string): Promise<{ tableId: string; sessionId: string; qrKey: string }> {
    const tRes = await gwRequest('post', '/v1/tables', 'ADMIN').send({
      label: `${labelPrefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      zoneId,
      capacity: 4,
    });
    expect(tRes.status).toBe(201);
    const tId = tRes.body.tableId;
    const qrRes = await gwRequest('get', `/v1/tables/${tId}/qr`, 'ADMIN');
    expect(qrRes.status).toBe(200);
    const qrKey = qrRes.body.qrKey || new URL(qrRes.body.url).searchParams.get('k') || '';

    const openRes = await gwRequest('post', '/v1/sessions/staff-open', 'ADMIN').send({ tableId: tId });
    expect(openRes.status).toBe(200);
    return { tableId: tId, sessionId: openRes.body.session.sessionId, qrKey };
  }

  async function createOrderForSession(sessionId: string, tableId: string, role: 'GUEST' | 'ADMIN' = 'ADMIN'): Promise<string> {
    const sessionBody = role === 'ADMIN' ? { sessionId } : {};
    const addRes = await gwRequest('post', '/v1/cart/items', role).send({
      ...sessionBody,
      productId,
      quantity: 1,
      modifiers: [],
    });
    expect(addRes.status).toBe(201);

    const confirmRes = await gwRequest('post', '/v1/cart/confirm', role).send({
      ...sessionBody,
      tableId,
    });
    expect(confirmRes.status).toBe(201);
    return confirmRes.body.id;
  }

  beforeAll(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-matrix-uploads-'));

    const idBoundary = await listenDelegateServer(() => identityApp);
    const catBoundary = await listenDelegateServer(() => catalogApp);
    const sessBoundary = await listenDelegateServer(() => sessionApp);
    const ordBoundary = await listenDelegateServer(() => orderingApp);
    identityServer = idBoundary.server;
    catalogServer = catBoundary.server;
    sessionServer = sessBoundary.server;
    orderingServer = ordBoundary.server;

    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = jwtSecret;
    process.env.INTERNAL_SHARED_SECRET = internalSecret;
    process.env.IDENTITY_DATABASE_URL = identityDbUrl;
    process.env.CATALOG_DATABASE_URL = catalogDbUrl;
    process.env.ORDERING_DATABASE_URL = orderingDbUrl;
    process.env.REDIS_URL = sessionRedisUrl;
    process.env.IDENTITY_INTERNAL_URL = idBoundary.url;
    process.env.CATALOG_INTERNAL_URL = `${catBoundary.url}/graphql`;
    process.env.SESSION_INTERNAL_URL = sessBoundary.url;
    process.env.ORDERING_INTERNAL_URL = ordBoundary.url;
    process.env.IDENTITY_SERVICE_URL = idBoundary.url;
    process.env.CATALOG_SERVICE_URL = catBoundary.url;
    process.env.SESSION_SERVICE_URL = sessBoundary.url;
    process.env.ORDERING_SERVICE_URL = ordBoundary.url;

    const { PrismaClient: IdentityPrismaClient } = require('../../identity/src/generated/client');
    const { PrismaClient: CatalogPrismaClient } = require('../../catalog/src/generated/client');
    const { PrismaClient: OrderingPrismaClient } = require('../../ordering/node_modules/@prisma/client');
    const Redis = require('../../session/node_modules/ioredis');

    identityPrisma = new IdentityPrismaClient({ datasources: { db: { url: identityDbUrl } } });
    catalogPrisma = new CatalogPrismaClient({ datasources: { db: { url: catalogDbUrl } } });
    orderingPrisma = new OrderingPrismaClient({ datasources: { db: { url: orderingDbUrl } } });
    sessionRedis = new Redis(sessionRedisUrl, { maxRetriesPerRequest: 1 });
    orderingRedis = new Redis(orderingRedisUrl, { maxRetriesPerRequest: 1 });

    try {
      await identityPrisma.$queryRaw`SELECT 1`;
      await catalogPrisma.$queryRaw`SELECT 1`;
      await orderingPrisma.$queryRaw`SELECT 1`;
      await sessionRedis.ping();
      await orderingRedis.ping();
    } catch (err: any) {
      throw new Error(
        `[ROLE-MATRIX] Postgres/Redis reales no disponibles para test-real. Ejecute pnpm test:hardening o levante infra de test. Detalle: ${err?.message || err}`
      );
    }

    await Promise.all([sessionRedis.flushdb(), orderingRedis.flushdb()]);

    const { createIdentityApp } = require('../../identity/src/app');
    const { PrismaTenantRepository } = require('../../identity/src/infrastructure/prisma/PrismaTenantRepository');
    const { PrismaUserRepository } = require('../../identity/src/infrastructure/prisma/PrismaUserRepository');
    const { PrismaRefreshTokenRepository } = require('../../identity/src/infrastructure/prisma/PrismaRefreshTokenRepository');

    identityApp = createIdentityApp({
      tenantRepo: new PrismaTenantRepository(identityPrisma),
      userRepo: new PrismaUserRepository(identityPrisma),
      refreshTokenRepo: new PrismaRefreshTokenRepository(identityPrisma),
      prisma: identityPrisma,
    });

    const { createCatalogApp } = require('../../catalog/src/app');
    const { PrismaCategoryRepository } = require('../../catalog/src/infrastructure/persistence/PrismaCategoryRepository');
    const { PrismaProductRepository } = require('../../catalog/src/infrastructure/persistence/PrismaProductRepository');
    const { PrismaModifierGroupRepository } = require('../../catalog/src/infrastructure/persistence/PrismaModifierGroupRepository');

    catalogApp = await createCatalogApp({
      categoryRepo: new PrismaCategoryRepository(catalogPrisma),
      productRepo: new PrismaProductRepository(catalogPrisma),
      modifierGroupRepo: new PrismaModifierGroupRepository(catalogPrisma),
      uploadDir,
    });

    const { createSessionApp } = require('../../session/src/app');
    const { RedisTableRepository } = require('../../session/src/infrastructure/redis/RedisTableRepository');
    const { RedisTableSessionRepository } = require('../../session/src/infrastructure/redis/RedisTableSessionRepository');
    const { RedisZoneRepository } = require('../../session/src/infrastructure/redis/RedisZoneRepository');
    const { RedisReservationRepository } = require('../../session/src/infrastructure/redis/RedisReservationRepository');
    const { JwtGuestTokenIssuer } = require('../../session/src/infrastructure/security/JwtGuestTokenIssuer');
    const { HttpIdentitySettingsAdapter: SessionIdentityAdapter } = require('../../session/src/infrastructure/identity/HttpIdentitySettingsAdapter');
    const { HttpOrderingServiceCallAdapter } = require('../../session/src/infrastructure/ordering/HttpOrderingServiceCallAdapter');

    sessionApp = createSessionApp({
      redis: sessionRedis,
      tableRepo: new RedisTableRepository(sessionRedis),
      sessionRepo: new RedisTableSessionRepository(sessionRedis),
      zoneRepo: new RedisZoneRepository(sessionRedis),
      reservationRepo: new RedisReservationRepository(sessionRedis),
      tokenIssuer: new JwtGuestTokenIssuer(),
      identitySettings: new SessionIdentityAdapter(idBoundary.url),
      orderingServiceCall: new HttpOrderingServiceCallAdapter(ordBoundary.url),
    });

    const { createOrderingApp } = require('../../ordering/src/app');
    const { RedisCartRepository } = require('../../ordering/src/infrastructure/persistence/RedisCartRepository');
    const { PrismaOrderRepository } = require('../../ordering/src/infrastructure/persistence/PrismaOrderRepository');
    const { PrismaPaymentRepository } = require('../../ordering/src/infrastructure/persistence/PrismaPaymentRepository');
    const { PrismaTransactionCoordinator } = require('../../ordering/src/infrastructure/persistence/PrismaTransactionCoordinator');
    const { RedisServiceCallRepository } = require('../../ordering/src/infrastructure/persistence/RedisServiceCallRepository');
    const { RedisEventPublisher } = require('../../ordering/src/infrastructure/events/RedisEventPublisher');
    const { GraphqlCatalogValidationAdapter } = require('../../ordering/src/infrastructure/catalog/GraphqlCatalogValidationAdapter');
    const { HttpSessionServiceAdapter } = require('../../ordering/src/infrastructure/session/HttpSessionServiceAdapter');
    const { HttpIdentitySettingsAdapter: OrderingIdentityAdapter } = require('../../ordering/src/infrastructure/identity/HttpIdentitySettingsAdapter');

    orderingApp = createOrderingApp({
      cartRepo: new RedisCartRepository(orderingRedis),
      orderRepo: new PrismaOrderRepository(orderingPrisma),
      paymentRepo: new PrismaPaymentRepository(orderingPrisma),
      txCoordinator: new PrismaTransactionCoordinator(orderingPrisma),
      serviceCallRepo: new RedisServiceCallRepository(orderingRedis),
      eventPublisher: new RedisEventPublisher(orderingRedis),
      catalogValidation: new GraphqlCatalogValidationAdapter(`${catBoundary.url}/graphql`),
      sessionService: new HttpSessionServiceAdapter(sessBoundary.url),
      identitySettings: new OrderingIdentityAdapter(idBoundary.url),
    });

    const { config: gatewayConfig } = require('../src/config');
    gatewayConfig.jwtSecret = jwtSecret;
    gatewayConfig.internalSharedSecret = internalSecret;
    gatewayConfig.services = {
      identity: idBoundary.url,
      catalog: catBoundary.url,
      session: sessBoundary.url,
      ordering: ordBoundary.url,
    };

    const { createApp } = require('../src/app');
    gatewayApp = createApp();
    const gwBound = await listenDelegateServer(() => gatewayApp);
    gatewayServer = gwBound.server;
    gatewayUrl = gwBound.url;

    // Seed Tenant + ADMIN
    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    tenantSlug = `matrix-resto-${uniqueSuffix}`;
    const adminEmail = `matrix-admin-${uniqueSuffix}@resto.test`;
    const regRes = await request(gatewayUrl)
      .post('/v1/auth/register')
      .send({
        restaurantName: `Matrix Resto ${uniqueSuffix}`,
        slug: tenantSlug,
        adminEmail,
        adminPassword: staffPassword,
        adminDisplayName: 'Matrix Admin',
      });
    expect(regRes.status).toBe(201);

    tenantId = regRes.body.tenant.id;
    adminRefreshToken = regRes.body.tokens.refreshToken;
    tokens = {} as any;
    userIds = {} as any;
    tokens.ADMIN = regRes.body.tokens.accessToken;
    userIds.ADMIN = regRes.body.user.id;

    // Seed M, S, W, C, MON via POST /v1/identity/users + /v1/auth/login
    for (const r of ['MANAGER', 'STAFF', 'WAITER', 'CASHIER', 'MONITOR'] as const) {
      await seedUserAndLogin(r);
    }

    // Seed CUSTOMER directly in Postgres (since POST /users doesn't allow CUSTOMER) and issue JWT via real /v1/auth/login
    const customerEmail = `matrix-customer-${uniqueSuffix}@resto.test`;
    const passwordHash = await bcrypt.hash(staffPassword, 10);
    const customerUser = await identityPrisma.user.create({
      data: {
        tenantId,
        email: customerEmail,
        displayName: 'Matrix Customer',
        role: 'CUSTOMER',
        status: 'ACTIVE',
        passwordHash,
      },
    });
    userIds.CUSTOMER = customerUser.id;
    const custLoginRes = await request(gatewayUrl)
      .post('/v1/auth/login')
      .send({ email: customerEmail, password: staffPassword, tenantSlug });
    expect(custLoginRes.status).toBe(200);
    tokens.CUSTOMER = custLoginRes.body.tokens.accessToken;

    // Seed Zone, Tables, and Guest Session via Gateway
    const zoneRes = await gwRequest('post', '/v1/zones', 'ADMIN').send({ name: 'Salon Matrix' });
    expect(zoneRes.status).toBe(201);
    zoneId = zoneRes.body.id ?? zoneRes.body.zoneId;

    const t1Res = await gwRequest('post', '/v1/tables', 'ADMIN').send({
      label: 'M-01',
      zoneId,
      capacity: 4,
    });
    expect(t1Res.status).toBe(201);
    primaryTableId = t1Res.body.tableId;
    if (t1Res.body.qrKey) {
      primaryTableQr = t1Res.body.qrKey;
    } else {
      const t1QrRes = await gwRequest('get', `/v1/tables/${primaryTableId}/qr`, 'ADMIN');
      expect(t1QrRes.status).toBe(200);
      primaryTableQr = t1QrRes.body.qrKey || new URL(t1QrRes.body.url).searchParams.get('k') || '';
    }

    const t2Res = await gwRequest('post', '/v1/tables', 'ADMIN').send({
      label: 'M-02',
      zoneId,
      capacity: 4,
    });
    expect(t2Res.status).toBe(201);
    secondaryTableId = t2Res.body.tableId;

    const openGuestRes = await gwRequest('post', '/v1/sessions/open').send({
      tenantId,
      tableId: primaryTableId,
      qrKey: primaryTableQr,
    });
    expect(openGuestRes.status).toBe(200);
    guestSessionId = openGuestRes.body.session.sessionId;
    tokens.GUEST = openGuestRes.body.guestToken;

    const openOtherRes = await gwRequest('post', '/v1/sessions/staff-open', 'ADMIN').send({
      tableId: secondaryTableId,
    });
    expect(openOtherRes.status).toBe(200);
    otherSessionId = openOtherRes.body.session.sessionId;

    // Seed Catalog entities via Gateway
    const catRes = await gwRequest('post', '/v1/graphql', 'ADMIN').send({
      query: `mutation { createCategory(input: { name: "Principales Matrix", sortOrder: 1, destination: "kitchen" }) { id } }`,
    });
    expect(catRes.body.errors).toBeUndefined();
    categoryId = catRes.body.data.createCategory.id;

    const prodRes = await gwRequest('post', '/v1/graphql', 'ADMIN').send({
      query: `mutation { createProduct(input: { categoryId: "${categoryId}", name: "Plato Matrix", price: 25, prepTimeMinutes: 15 }) { id } }`,
    });
    expect(prodRes.body.errors).toBeUndefined();
    productId = prodRes.body.data.createProduct.id;

    const grpRes = await gwRequest('post', '/v1/graphql', 'ADMIN').send({
      query: `mutation { createModifierGroup(input: { name: "Salsas Matrix", minSelections: 0, maxSelections: 1 }) { id } }`,
    });
    expect(grpRes.body.errors).toBeUndefined();
    modifierGroupId = grpRes.body.data.createModifierGroup.id;
  }, 60000);

  afterAll(async () => {
    await closeHttpServer(gatewayServer);
    await closeHttpServer(orderingServer);
    await closeHttpServer(sessionServer);
    await closeHttpServer(catalogServer);
    await closeHttpServer(identityServer);

    if (tenantId) {
      await orderingPrisma.orderStatusEvent
        .deleteMany({ where: { order: { tenantId } } })
        .catch(() => {});
      await orderingPrisma.orderItemModifier
        .deleteMany({ where: { orderItem: { order: { tenantId } } } })
        .catch(() => {});
      await orderingPrisma.orderItem
        .deleteMany({ where: { order: { tenantId } } })
        .catch(() => {});
      await orderingPrisma.order.deleteMany({ where: { tenantId } }).catch(() => {});
      await orderingPrisma.payment.deleteMany({ where: { tenantId } }).catch(() => {});
      await orderingPrisma.cartReservationFence
        .deleteMany({ where: { tenantId } })
        .catch(() => {});

      await catalogPrisma.productModifierGroup
        .deleteMany({ where: { product: { tenantId } } })
        .catch(() => {});
      await catalogPrisma.modifierOption
        .deleteMany({ where: { group: { tenantId } } })
        .catch(() => {});
      await catalogPrisma.modifierGroup.deleteMany({ where: { tenantId } }).catch(() => {});
      await catalogPrisma.product.deleteMany({ where: { tenantId } }).catch(() => {});
      await catalogPrisma.category.deleteMany({ where: { tenantId } }).catch(() => {});

      const users = await identityPrisma.user
        .findMany({ where: { tenantId }, select: { id: true } })
        .catch(() => []);
      const uIds = users.map((u: any) => u.id);
      if (uIds.length > 0) {
        await identityPrisma.refreshToken
          .deleteMany({ where: { userId: { in: uIds } } })
          .catch(() => {});
      }
      await identityPrisma.user.deleteMany({ where: { tenantId } }).catch(() => {});
      await identityPrisma.tenant.deleteMany({ where: { id: tenantId } }).catch(() => {});
    }

    if (sessionRedis) {
      await sessionRedis.flushdb().catch(() => {});
      await sessionRedis.quit().catch(() => {});
    }
    if (orderingRedis) {
      await orderingRedis.flushdb().catch(() => {});
      await orderingRedis.quit().catch(() => {});
    }
    if (identityPrisma) await identityPrisma.$disconnect().catch(() => {});
    if (catalogPrisma) await catalogPrisma.$disconnect().catch(() => {});
    if (orderingPrisma) await orderingPrisma.$disconnect().catch(() => {});

    if (uploadDir && fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }

    for (const [k, v] of Object.entries(origEnv)) {
      if (v !== undefined) {
        process.env[k] = v;
      } else {
        delete process.env[k];
      }
    }
  });

  describe('Identity Matrix (/v1/auth/*, /v1/identity/*, /v1/tenant/settings)', () => {
    it('public /v1/auth/refresh rotates ADMIN token', async () => {
      const res = await gwRequest('post', '/v1/auth/refresh').send({
        refreshToken: adminRefreshToken,
      });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      adminRefreshToken = res.body.refreshToken;
    });

    it.each(ALL_ROLES)(
      'POST /v1/auth/logout permite paso por gateway para rol %s (sin 401/403); sin token devuelve 401',
      async (role) => {
        const unauth = await gwRequest('post', '/v1/auth/logout');
        expect(unauth.status).toBe(401);

        const res = await gwRequest('post', '/v1/auth/logout', role);
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(403);
      }
    );

    it.each(ALL_ROLES)(
      'POST /v1/auth/change-password: solo GUEST bloqueado con 403; resto pasa gateway hacia servicio',
      async (role) => {
        const res = await gwRequest('post', '/v1/auth/change-password', role).send({
          currentPassword: 'WrongPassword1!',
          newPassword: 'AnotherValidPassword1!',
        });
        if (role === 'GUEST') {
          expect(res.status).toBe(403);
        } else {
          // Wrong currentPassword hits identity validation (401 INVALID_CREDENTIALS), proving authorization passed
          expect(res.status).toBe(401);
        }
      }
    );

    it.each(ALL_ROLES)(
      'GET /v1/identity/me: 200 para usuarios con userId; GUEST pasa gateway y servicio pide userId (401)',
      async (role) => {
        const res = await gwRequest('get', '/v1/identity/me', role);
        if (role === 'GUEST') {
          expect([401, 404]).toContain(res.status);
        } else {
          expect(res.status).toBe(200);
          expect(res.body.role).toBe(role);
        }
      }
    );

    it.each(ALL_ROLES)(
      'GET /v1/identity/users: permitido solo para ADMIN y MANAGER',
      async (role) => {
        const res = await gwRequest('get', '/v1/identity/users', role);
        if (role === 'ADMIN' || role === 'MANAGER') {
          expect(res.status).toBe(200);
          expect(Array.isArray(res.body)).toBe(true);
        } else {
          expect(res.status).toBe(403);
        }
      }
    );

    it.each(ALL_ROLES)(
      'POST /v1/identity/users: solo ADMIN autorizado (resto 403); Q6 rechaza rol ADMIN destino (400)',
      async (role) => {
        const email = `create-check-${role.toLowerCase()}-${Date.now()}@resto.test`;
        const res = await gwRequest('post', '/v1/identity/users', role).send({
          email,
          displayName: 'Check User',
          password: staffPassword,
          role: 'WAITER',
        });

        if (role === 'ADMIN') {
          expect(res.status).toBe(201);
          const rejectAdminTarget = await gwRequest('post', '/v1/identity/users', 'ADMIN').send({
            email: `bad-admin-${Date.now()}@resto.test`,
            displayName: 'Bad Admin',
            password: staffPassword,
            role: 'ADMIN',
          });
          expect(rejectAdminTarget.status).toBe(400);
        } else {
          expect(res.status).toBe(403);
        }
      }
    );

    it('PATCH /v1/identity/users/:id, disable, enable, reset-password: solo ADMIN (resto 403) + bloqueos self/ADMIN', async () => {
      const targetEmail = `target-ops-${Date.now()}@resto.test`;
      const created = await gwRequest('post', '/v1/identity/users', 'ADMIN').send({
        email: targetEmail,
        displayName: 'Target Ops',
        password: staffPassword,
        role: 'WAITER',
      });
      expect(created.status).toBe(201);
      const targetId = created.body.id;

      for (const role of ALL_ROLES) {
        const patchRes = await gwRequest('patch', `/v1/identity/users/${targetId}`, role).send({
          displayName: `Edited ${role}`,
        });
        const disRes = await gwRequest('post', `/v1/identity/users/${targetId}/disable`, role);
        const enRes = await gwRequest('post', `/v1/identity/users/${targetId}/enable`, role);
        const resetRes = await gwRequest(
          'post',
          `/v1/identity/users/${targetId}/reset-password`,
          role
        ).send({ password: 'NewTempPassword123!' });

        if (role === 'ADMIN') {
          expect(patchRes.status).toBe(200);
          expect(disRes.status).toBe(200);
          expect(enRes.status).toBe(200);
          expect(resetRes.status).toBe(200);
        } else {
          expect(patchRes.status).toBe(403);
          expect(disRes.status).toBe(403);
          expect(enRes.status).toBe(403);
          expect(resetRes.status).toBe(403);
        }
      }

      // Admin cannot change own role or disable self
      const selfRoleChange = await gwRequest('patch', `/v1/identity/users/${userIds.ADMIN}`, 'ADMIN').send({
        role: 'MANAGER',
      });
      expect(selfRoleChange.status).toBe(403);

      const selfDisable = await gwRequest('post', `/v1/identity/users/${userIds.ADMIN}/disable`, 'ADMIN');
      expect(selfDisable.status).toBe(403);
    });

    it.each(ALL_ROLES)(
      'GET /v1/tenant/settings: A/M/S/W/C/MON ven settings completos (H7); CU y GUEST solo operatingMode',
      async (role) => {
        const res = await gwRequest('get', '/v1/tenant/settings', role);
        expect(res.status).toBe(200);
        expect(res.body.operatingMode).toBeDefined();

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER', 'MONITOR'].includes(role)) {
          expect(res.body.estimatedPrepMinutes).toBeDefined();
          expect(res.body.invoiceMode).toBeDefined();
        } else {
          expect(res.body.estimatedPrepMinutes).toBeUndefined();
          expect(res.body.invoiceMode).toBeUndefined();
        }
      }
    );

    it.each(ALL_ROLES)(
      'PATCH /v1/tenant/settings: permitido solo para ADMIN y MANAGER',
      async (role) => {
        const res = await gwRequest('patch', '/v1/tenant/settings', role).send({
          estimatedPrepMinutes: 18,
        });
        if (role === 'ADMIN' || role === 'MANAGER') {
          expect(res.status).toBe(200);
        } else {
          expect(res.status).toBe(403);
        }
      }
    );
  });

  describe('Catalog Matrix (/v1/graphql, /v1/uploads, /uploads/:file)', () => {
    it.each(ALL_ROLES)(
      'Queries publicas (categories, products) permitidas para %s; category(id), product(id), modifierGroups bloqueadas solo para GUEST',
      async (role) => {
        const publicRes = await gwRequest('post', '/v1/graphql', role).send({
          query: `query { categories { id name } products { id name } }`,
        });
        expect(publicRes.status).toBe(200);
        expect(publicRes.body.errors).toBeUndefined();

        for (const restrictedQuery of [
          `query { category(id: "${categoryId}") { id } }`,
          `query { product(id: "${productId}") { id } }`,
          `query { modifierGroups { id } }`,
        ]) {
          const rRes = await gwRequest('post', '/v1/graphql', role).send({ query: restrictedQuery });
          if (role === 'GUEST') {
            expect(rRes.body.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
          } else {
            expect(rRes.body.errors).toBeUndefined();
          }
        }
      }
    );

    it.each(ALL_ROLES)(
      'Mutaciones de catalogo: permitidas solo para ADMIN y MANAGER (resto FORBIDDEN)',
      async (role) => {
        const mutation = `
          mutation {
            setProductAvailability(id: "${productId}", isAvailable: true) {
              id
              isAvailable
            }
          }
        `;
        const res = await gwRequest('post', '/v1/graphql', role).send({ query: mutation });
        if (role === 'ADMIN' || role === 'MANAGER') {
          expect(res.body.errors).toBeUndefined();
          expect(res.body.data?.setProductAvailability?.id).toBe(productId);
        } else {
          expect(res.body.errors).toBeDefined();
          expect(res.body.errors[0]?.extensions?.code).toBe('FORBIDDEN');
        }
      }
    );

    it('POST /v1/uploads (A, M -> 201; resto -> 403) y GET /uploads/:file publico -> 200', async () => {
      const pngBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      ]);

      let uploadedPath: string | null = null;
      for (const role of ALL_ROLES) {
        const res = await gwRequest('post', '/v1/uploads', role).attach('file', pngBuffer, 'matrix.png');
        if (role === 'ADMIN' || role === 'MANAGER') {
          expect(res.status).toBe(201);
          expect(res.body.url).toMatch(/^\/uploads\//);
          uploadedPath = res.body.url;
        } else {
          expect(res.status).toBe(403);
        }
      }

      expect(uploadedPath).not.toBeNull();
      const getDirect = await gwRequest('get', uploadedPath!);
      expect(getDirect.status).toBe(200);
      const getV1 = await gwRequest('get', `/v1${uploadedPath!}`);
      expect(getV1.status).toBe(200);
    });
  });

  describe('Session Matrix (zones, tables, qr, sessions, reservations)', () => {
    it.each(ALL_ROLES)('GET /v1/zones, GET /v1/tables y GET /v1/sessions respetan matriz (MONITOR solo /v1/tables proyectado)', async (role) => {
      const zRes = await gwRequest('get', '/v1/zones', role);
      const tRes = await gwRequest('get', '/v1/tables', role);
      const sRes = await gwRequest('get', '/v1/sessions', role);

      if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER'].includes(role)) {
        expect(zRes.status).toBe(200);
        expect(tRes.status).toBe(200);
        expect(sRes.status).toBe(200);
      } else if (role === 'MONITOR') {
        expect(zRes.status).toBe(403);
        expect(sRes.status).toBe(403);
        expect(tRes.status).toBe(200);
        expect(Array.isArray(tRes.body)).toBe(true);
        expect(tRes.body.length).toBeGreaterThan(0);
        for (const item of tRes.body) {
          expect(Object.keys(item).sort()).toEqual(['label', 'tableId']);
        }
      } else {
        expect(zRes.status).toBe(403);
        expect(tRes.status).toBe(403);
        expect(sRes.status).toBe(403);
      }
    });

    it('POST/PATCH/DELETE /v1/zones y /v1/tables/* y qr/rotate: permitido solo ADMIN y MANAGER', async () => {
      for (const role of ALL_ROLES) {
        const isAM = role === 'ADMIN' || role === 'MANAGER';

        const zCreate = await gwRequest('post', '/v1/zones', role).send({
          name: `Zona-${role}-${Date.now()}`,
        });
        const tCreate = await gwRequest('post', '/v1/tables', role).send({
          label: `Tbl-${role}-${Date.now()}`,
          zoneId,
          capacity: 2,
        });
        const tBatch = await gwRequest('post', '/v1/tables/batch', role).send({
          zoneId,
          labels: [`B-${role}-${Date.now()}`],
          capacity: 2,
        });
        const tPatch = await gwRequest('patch', `/v1/tables/${secondaryTableId}`, role).send({
          capacity: 4,
        });
        const tBatchPatch = await gwRequest('patch', '/v1/tables/batch', role).send({
          updates: [{ tableId: secondaryTableId, status: 'AVAILABLE' }],
        });
        const rotateRes = await gwRequest('post', `/v1/tables/${secondaryTableId}/qr/rotate`, role);

        if (isAM) {
          expect(zCreate.status).toBe(201);
          expect(tCreate.status).toBe(201);
          expect(tBatch.status).toBe(201);
          expect(tPatch.status).toBe(200);
          expect(tBatchPatch.status).toBe(200);
          expect(rotateRes.status).toBe(200);

          const zId = zCreate.body.id ?? zCreate.body.zoneId;
          const tId = tCreate.body.tableId;
          const bId = tBatch.body.tables[0].tableId;

          const zPatch = await gwRequest('patch', `/v1/zones/${zId}`, role).send({
            name: `ZonaUpd-${role}`,
          });
          expect(zPatch.status).toBe(200);

          const tDel = await gwRequest('delete', `/v1/tables/${tId}`, role);
          expect(tDel.status).toBe(200);

          const batchDel = await gwRequest('post', '/v1/tables/batch/delete', role).send({
            tableIds: [bId],
          });
          expect(batchDel.status).toBe(200);

          const zDel = await gwRequest('delete', `/v1/zones/${zId}`, role);
          expect(zDel.status).toBe(200);
        } else {
          expect(zCreate.status).toBe(403);
          expect(tCreate.status).toBe(403);
          expect(tBatch.status).toBe(403);
          expect(tPatch.status).toBe(403);
          expect(tBatchPatch.status).toBe(403);
          expect(rotateRes.status).toBe(403);

          const zPatch = await gwRequest('patch', `/v1/zones/${zoneId}`, role).send({ name: 'X' });
          const zDel = await gwRequest('delete', `/v1/zones/${zoneId}`, role);
          const tDel = await gwRequest('delete', `/v1/tables/${secondaryTableId}`, role);
          const bDel = await gwRequest('post', '/v1/tables/batch/delete', role).send({
            tableIds: [secondaryTableId],
          });
          expect(zPatch.status).toBe(403);
          expect(zDel.status).toBe(403);
          expect(tDel.status).toBe(403);
          expect(bDel.status).toBe(403);
        }
      }
    });

    it.each(ALL_ROLES)(
      'GET /v1/tables/:tableId/qr y POST /v1/sessions/staff-open: permitido A, M, S, W',
      async (role) => {
        const qrRes = await gwRequest('get', `/v1/tables/${primaryTableId}/qr`, role);
        const freshTable = await gwRequest('post', '/v1/tables', 'ADMIN').send({
          label: `Open-${role}-${Date.now()}`,
          zoneId,
        });
        expect(freshTable.status).toBe(201);

        const openRes = await gwRequest('post', '/v1/sessions/staff-open', role).send({
          tableId: freshTable.body.tableId,
        });

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER'].includes(role)) {
          expect(qrRes.status).toBe(200);
          expect(openRes.status).toBe(200);
        } else {
          expect(qrRes.status).toBe(403);
          expect(openRes.status).toBe(403);
        }
      }
    );

    it('GET /v1/sessions/:id, bill-request, bill-reopen, close y move respetan matriz completa', async () => {
      for (const role of ALL_ROLES) {
        const resOwnOrAny = await gwRequest('get', `/v1/sessions/${guestSessionId}`, role);
        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER', 'GUEST'].includes(role)) {
          expect(resOwnOrAny.status).toBe(200);
        } else {
          expect(resOwnOrAny.status).toBe(403);
        }

        if (role === 'GUEST') {
          const otherRes = await gwRequest('get', `/v1/sessions/${otherSessionId}`, 'GUEST');
          expect(otherRes.status).toBe(403);
        }
      }

      // bill-request + bill-reopen + close + move
      for (const role of ALL_ROLES) {
        const { sessionId: sessId } = await ensureActiveTableAndSession(`sess-${role}`);
        const billReq = await gwRequest('post', `/v1/sessions/${sessId}/bill-request`, role);
        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER'].includes(role)) {
          expect(billReq.status).toBe(200);
        } else {
          // GUEST on other sessionId, MON and CU all get 403
          expect(billReq.status).toBe(403);
        }

        if (role !== 'GUEST') {
          if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER'].includes(role)) {
            const reopenRes = await gwRequest('post', `/v1/sessions/${sessId}/bill-reopen`, role);
            if (['ADMIN', 'MANAGER', 'STAFF'].includes(role)) {
              expect(reopenRes.status).toBe(200);
            } else {
              expect(reopenRes.status).toBe(403);
            }
          }
        } else {
          const reopenGuest = await gwRequest(
            'post',
            `/v1/sessions/${guestSessionId}/bill-reopen`,
            'GUEST'
          );
          expect(reopenGuest.status).toBe(403);
        }

        // close via PATCH & POST
        const { sessionId: closePatchId } = await ensureActiveTableAndSession(`cp-${role}`);
        const closePatchRes = await gwRequest('patch', `/v1/sessions/${closePatchId}/close`, role);
        const { sessionId: closePostId } = await ensureActiveTableAndSession(`cpost-${role}`);
        const closePostRes = await gwRequest('post', `/v1/sessions/${closePostId}/close`, role);

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER'].includes(role)) {
          expect(closePatchRes.status).toBe(200);
          expect(closePostRes.status).toBe(200);
        } else {
          expect(closePatchRes.status).toBe(403);
          expect(closePostRes.status).toBe(403);
        }

        // move via /:id/move and /sessions/move
        const { sessionId: moveSessId } = await ensureActiveTableAndSession(`mv-${role}`);
        const targetRes = await gwRequest('post', '/v1/tables', 'ADMIN').send({
          label: `MvTgt-${role}-${Date.now()}`,
          zoneId,
        });
        expect(targetRes.status).toBe(201);
        const targetTableId = targetRes.body.tableId;

        const moveParamRes = await gwRequest('post', `/v1/sessions/${moveSessId}/move`, role).send({
          targetTableId,
        });
        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER'].includes(role)) {
          expect(moveParamRes.status).toBe(200);
          const target2 = await gwRequest('post', '/v1/tables', 'ADMIN').send({
            label: `MvTgt2-${role}-${Date.now()}`,
            zoneId,
          });
          const moveBodyRes = await gwRequest('post', '/v1/sessions/move', role).send({
            sessionId: moveSessId,
            targetTableId: target2.body.tableId,
          });
          expect(moveBodyRes.status).toBe(200);
        } else {
          expect(moveParamRes.status).toBe(403);
          const moveBodyRes = await gwRequest('post', '/v1/sessions/move', role).send({
            sessionId: moveSessId,
            targetTableId,
          });
          expect(moveBodyRes.status).toBe(403);
        }
      }

      // GUEST own bill-request (and reopen back so guestSession stays active)
      const guestBill = await gwRequest(
        'post',
        `/v1/sessions/${guestSessionId}/bill-request`,
        'GUEST'
      );
      expect(guestBill.status).toBe(200);
      const reopenByAdmin = await gwRequest(
        'post',
        `/v1/sessions/${guestSessionId}/bill-reopen`,
        'ADMIN'
      );
      expect(reopenByAdmin.status).toBe(200);
    });

    it('/v1/reservations/*: permitido solo ADMIN, MANAGER y STAFF (WAITER y resto -> 403)', async () => {
      for (const role of ALL_ROLES) {
        const listRes = await gwRequest('get', '/v1/reservations', role);
        const freeTable = await gwRequest('post', '/v1/tables', 'ADMIN').send({
          label: `ResTbl-${role}-${Date.now()}`,
          zoneId,
        });
        expect(freeTable.status).toBe(201);
        const futureIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();

        const createRes = await gwRequest('post', '/v1/reservations', role).send({
          tableId: freeTable.body.tableId,
          customerName: 'Cliente Matrix',
          phone: '3001234567',
          partySize: 2,
          reservedFor: futureIso,
        });

        if (['ADMIN', 'MANAGER', 'STAFF'].includes(role)) {
          expect(listRes.status).toBe(200);
          expect(createRes.status).toBe(201);
          const resId = createRes.body.id ?? createRes.body.reservationId;

          const patchRes = await gwRequest('patch', `/v1/reservations/${resId}`, role).send({
            partySize: 4,
          });
          expect(patchRes.status).toBe(200);

          const seatRes = await gwRequest('post', `/v1/reservations/${resId}/seat`, role);
          expect(seatRes.status).toBe(200);

          const cancelSeed = await gwRequest('post', '/v1/reservations', 'ADMIN').send({
            tableId: (
              await gwRequest('post', '/v1/tables', 'ADMIN').send({
                label: `ResCan-${role}-${Date.now()}`,
                zoneId,
              })
            ).body.tableId,
            customerName: 'Cancelar Matrix',
            phone: '3009998888',
            partySize: 2,
            reservedFor: futureIso,
          });
          expect(cancelSeed.status).toBe(201);
          const cancelRes = await gwRequest(
            'patch',
            `/v1/reservations/${cancelSeed.body.id ?? cancelSeed.body.reservationId}/cancel`,
            role
          );
          expect(cancelRes.status).toBe(200);
        } else {
          expect(listRes.status).toBe(403);
          expect(createRes.status).toBe(403);
          const patchDenied = await gwRequest('patch', '/v1/reservations/fake-id', role).send({
            partySize: 3,
          });
          const cancelDenied = await gwRequest('patch', '/v1/reservations/fake-id/cancel', role);
          const seatDenied = await gwRequest('post', '/v1/reservations/fake-id/seat', role);
          expect(patchDenied.status).toBe(403);
          expect(cancelDenied.status).toBe(403);
          expect(seatDenied.status).toBe(403);
        }
      }
    });
  });

  describe('Ordering Matrix (cart, orders, cancel, service-calls, checkout)', () => {
    it('/v1/cart/* (GET, POST items, PATCH item, DELETE item, POST confirm): G en su sesion y A,M,S,W con x-session-id; C,MON,CU -> 403', async () => {
      for (const role of ALL_ROLES) {
        const sessionQuery = role === 'GUEST' ? '' : `?sessionId=${encodeURIComponent(otherSessionId)}`;
        const sessionBody = role === 'GUEST' ? {} : { sessionId: otherSessionId };

        const getRes = await gwRequest('get', `/v1/cart${sessionQuery}`, role);
        const addRes = await gwRequest('post', '/v1/cart/items', role).send({
          ...sessionBody,
          productId,
          quantity: 1,
          modifiers: [],
        });

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'GUEST'].includes(role)) {
          expect(getRes.status).toBe(200);
          expect(addRes.status).toBe(201);
          const itemId = addRes.body.items[0].cartItemId;

          const patchRes = await gwRequest(
            'patch',
            `/v1/cart/items/${itemId}`,
            role
          ).send({ ...sessionBody, quantity: 2 });
          expect(patchRes.status).toBe(200);

          const delRes = await gwRequest(
            'delete',
            `/v1/cart/items/${itemId}${sessionQuery}`,
            role
          );
          expect(delRes.status).toBe(200);

          const add2 = await gwRequest('post', '/v1/cart/items', role).send({
            ...sessionBody,
            productId,
            quantity: 1,
            modifiers: [],
          });
          expect(add2.status).toBe(201);

          const confirmRes = await gwRequest('post', '/v1/cart/confirm', role).send({
            ...sessionBody,
            tableId: role === 'GUEST' ? primaryTableId : secondaryTableId,
            ...(role !== 'GUEST' ? { estimatedMinutes: 12 } : {}),
          });
          expect(confirmRes.status).toBe(201);
          if (role !== 'GUEST') {
            expect(confirmRes.body.estimatedMinutes).toBe(12);
          }
        } else {
          expect(getRes.status).toBe(403);
          expect(addRes.status).toBe(403);
          const patchDenied = await gwRequest('patch', '/v1/cart/items/ci-1', role).send({
            ...sessionBody,
            quantity: 2,
          });
          const delDenied = await gwRequest('delete', `/v1/cart/items/ci-1${sessionQuery}`, role);
          const confDenied = await gwRequest('post', '/v1/cart/confirm', role).send({
            ...sessionBody,
            tableId: secondaryTableId,
          });
          expect(patchDenied.status).toBe(403);
          expect(delDenied.status).toBe(403);
          expect(confDenied.status).toBe(403);
        }
      }
    });

    it('POST /v1/orders/confirm: GUEST crea orden; C, MON, CU -> 403', async () => {
      const addRes = await gwRequest('post', '/v1/cart/items', 'GUEST').send({
        productId,
        quantity: 1,
        modifiers: [],
      });
      expect(addRes.status).toBe(201);

      const guestConfirm = await gwRequest('post', '/v1/orders/confirm', 'GUEST').send({
        tableId: primaryTableId,
      });
      expect(guestConfirm.status).toBe(201);

      for (const deniedRole of ['CASHIER', 'MONITOR', 'CUSTOMER'] as const) {
        const res = await gwRequest('post', '/v1/orders/confirm', deniedRole).send({
          tableId: primaryTableId,
        });
        expect(res.status).toBe(403);
      }
    });

    it('GET /v1/orders, GET /v1/orders/:id, GET /v1/orders/:id/history respetan scopes por rol', async () => {
      const otherOrderId = await createOrderForSession(otherSessionId, secondaryTableId, 'ADMIN');

      for (const role of ALL_ROLES) {
        const listRes = await gwRequest('get', '/v1/orders', role);
        const detailRes = await gwRequest('get', `/v1/orders/${otherOrderId}`, role);
        const histRes = await gwRequest('get', `/v1/orders/${otherOrderId}/history`, role);

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'MONITOR'].includes(role)) {
          expect(listRes.status).toBe(200);
          expect(detailRes.status).toBe(200);
          expect(histRes.status).toBe(200);
        } else if (role === 'CASHIER') {
          expect(listRes.status).toBe(403);
          expect(detailRes.status).toBe(200);
          expect(histRes.status).toBe(403);
        } else if (role === 'CUSTOMER') {
          expect(listRes.status).toBe(403);
          expect(detailRes.status).toBe(403);
          expect(histRes.status).toBe(403);
        } else if (role === 'GUEST') {
          expect(listRes.status).toBe(200);
          expect(detailRes.status).toBe(403);
          expect(histRes.status).toBe(403);
        }
      }

      // GUEST reading own session order + history
      const guestOrderId = await createOrderForSession(guestSessionId, primaryTableId, 'GUEST');
      const ownDetail = await gwRequest('get', `/v1/orders/${guestOrderId}`, 'GUEST');
      const ownHist = await gwRequest('get', `/v1/orders/${guestOrderId}/history`, 'GUEST');
      expect(ownDetail.status).toBe(200);
      expect(ownHist.status).toBe(200);
    });

    it('PATCH /v1/orders/:id/status, /delay y cancel (/status=CANCELLED + PATCH/POST /cancel) respetan Q7', async () => {
      for (const role of ALL_ROLES) {
        const orderIdForStatus = await createOrderForSession(otherSessionId, secondaryTableId, 'ADMIN');
        const statusRes = await gwRequest('patch', `/v1/orders/${orderIdForStatus}/status`, role).send({
          status: 'IN_KITCHEN',
        });
        const delayRes = await gwRequest('patch', `/v1/orders/${orderIdForStatus}/delay`, role).send({
          delayMinutes: 10,
        });

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'MONITOR'].includes(role)) {
          expect(statusRes.status).toBe(200);
          expect(delayRes.status).toBe(200);
        } else {
          expect(statusRes.status).toBe(403);
          expect(delayRes.status).toBe(403);
        }

        // Q7: Cancel only ADMIN & MANAGER
        const orderForStatusCancel = await createOrderForSession(otherSessionId, secondaryTableId, 'ADMIN');
        const cancelStatusRes = await gwRequest(
          'patch',
          `/v1/orders/${orderForStatusCancel}/status`,
          role
        ).send({ status: 'CANCELLED', reason: 'matrix-q7' });

        const orderForPatchCancel = await createOrderForSession(otherSessionId, secondaryTableId, 'ADMIN');
        const patchCancelRes = await gwRequest(
          'patch',
          `/v1/orders/${orderForPatchCancel}/cancel`,
          role
        ).send({ reason: 'matrix-q7' });

        const orderForPostCancel = await createOrderForSession(otherSessionId, secondaryTableId, 'ADMIN');
        const postCancelRes = await gwRequest(
          'post',
          `/v1/orders/${orderForPostCancel}/cancel`,
          role
        ).send({ reason: 'matrix-q7' });

        if (role === 'ADMIN' || role === 'MANAGER') {
          expect(cancelStatusRes.status).toBe(200);
          expect(cancelStatusRes.body.status).toBe('CANCELLED');
          expect(cancelStatusRes.body.kitchenStatus).toBe('CANCELLED');

          expect(patchCancelRes.status).toBe(200);
          expect(patchCancelRes.body.status).toBe('CANCELLED');

          expect(postCancelRes.status).toBe(200);
          expect(postCancelRes.body.status).toBe('CANCELLED');
        } else {
          expect(cancelStatusRes.status).toBe(403);
          expect(patchCancelRes.status).toBe(403);
          expect(postCancelRes.status).toBe(403);
        }
      }
    });

    it('Service Calls (POST, GET, PATCH resolve) respetan matriz completa', async () => {
      for (const role of ALL_ROLES) {
        const sessionBody = role === 'GUEST' ? {} : { sessionId: otherSessionId };
        const postCall = await gwRequest('post', '/v1/service-calls', role).send({
          ...sessionBody,
          tableId: role === 'GUEST' ? primaryTableId : secondaryTableId,
          type: 'WAITER_CALL',
          note: `Call from ${role}`,
        });

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'GUEST'].includes(role)) {
          expect(postCall.status).toBe(201);
        } else {
          // H2: C, MON, CU passing explicit x-session-id get 403
          expect(postCall.status).toBe(403);
        }
      }

      for (const role of ALL_ROLES) {
        const seedCall = await gwRequest('post', '/v1/service-calls', 'GUEST').send({
          tableId: primaryTableId,
          type: 'BILL_REQUEST',
          note: 'Resolve check',
        });
        expect(seedCall.status).toBe(201);
        const callId = seedCall.body.callId ?? seedCall.body.id;

        const listRes = await gwRequest('get', '/v1/service-calls', role);
        const resolveRes = await gwRequest('patch', `/v1/service-calls/${callId}/resolve`, role);

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'MONITOR', 'CASHIER'].includes(role)) {
          expect(listRes.status).toBe(200);
          expect(resolveRes.status).toBe(200);
        } else {
          expect(listRes.status).toBe(403);
          expect(resolveRes.status).toBe(403);
        }
      }
    });

    it('Checkout (GET /:sessionId, POST /confirm, closePendingOrders, POST /retry-invoice) respeta matriz completa', async () => {
      for (const role of ALL_ROLES) {
        const { tableId: chkTableId, sessionId: chkSessionId } =
          await ensureActiveTableAndSession(`chk-${role}`);
        const ordId = await createOrderForSession(chkSessionId, chkTableId, 'ADMIN');

        // Advance order to DELIVERED so normal checkout is permitted
        for (const st of ['IN_KITCHEN', 'READY', 'DELIVERED']) {
          const adv = await gwRequest('patch', `/v1/orders/${ordId}/status`, 'ADMIN').send({
            status: st,
          });
          expect(adv.status).toBe(200);
        }

        const getBillRes = await gwRequest('get', `/v1/checkout/${chkSessionId}`, role);
        const confirmRes = await gwRequest('post', '/v1/checkout/confirm', role).send({
          sessionId: chkSessionId,
          tableId: chkTableId,
          method: 'CASH',
        });

        if (['ADMIN', 'MANAGER', 'STAFF', 'WAITER', 'CASHIER'].includes(role)) {
          expect(getBillRes.status).toBe(200);
          expect(confirmRes.status).toBe(201);

          // Force payment invoiceStatus = 'failed' to verify retry-invoice role authz
          await orderingPrisma.payment.update({
            where: {
              tenantId_sessionId: { tenantId, sessionId: chkSessionId },
            },
            data: { invoiceStatus: 'failed' },
          });
          const retryRes = await gwRequest(
            'post',
            `/v1/checkout/${chkSessionId}/retry-invoice`,
            role
          ).send({});
          expect(retryRes.status).toBe(200);
        } else {
          expect(getBillRes.status).toBe(403);
          expect(confirmRes.status).toBe(403);

          const retryDenied = await gwRequest(
            'post',
            `/v1/checkout/${chkSessionId}/retry-invoice`,
            role
          ).send({});
          expect(retryDenied.status).toBe(403);
        }
      }

      // closePendingOrders: true allowed only for ADMIN and MANAGER
      for (const role of ALL_ROLES) {
        const { tableId: pTableId, sessionId: pSessId } =
          await ensureActiveTableAndSession(`pend-${role}`);
        await createOrderForSession(pSessId, pTableId, 'ADMIN');

        const forceCheckout = await gwRequest('post', '/v1/checkout/confirm', role).send({
          sessionId: pSessId,
          tableId: pTableId,
          method: 'CARD',
          closePendingOrders: true,
        });

        if (role === 'ADMIN' || role === 'MANAGER') {
          expect(forceCheckout.status).toBe(201);
        } else {
          expect(forceCheckout.status).toBe(403);
        }
      }
    });
  });
});
