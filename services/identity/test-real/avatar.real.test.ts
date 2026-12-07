import request from 'supertest';
import { createIdentityApp } from '../src/app';
import { PrismaTenantRepository } from '../src/infrastructure/prisma/PrismaTenantRepository';
import { PrismaUserRepository } from '../src/infrastructure/prisma/PrismaUserRepository';
import { PrismaRefreshTokenRepository } from '../src/infrastructure/prisma/PrismaRefreshTokenRepository';
import {
  ensureContractEnv,
  getTestPrisma,
  truncateIdentityDb,
  disconnectTestPrisma,
} from './contract-helper';

describe('U1: User avatarUrl Persistence & Migration Contract Test (Postgres Real)', () => {
  let app: ReturnType<typeof createIdentityApp>;
  const prisma = getTestPrisma();
  let tenantRepo: PrismaTenantRepository;
  let userRepo: PrismaUserRepository;

  const origSecret = process.env.INTERNAL_SHARED_SECRET;

  function authRequest(method: 'get' | 'post' | 'patch', path: string) {
    const req = request(app)[method](path);
    if (process.env.INTERNAL_SHARED_SECRET) {
      req.set('x-internal-token', process.env.INTERNAL_SHARED_SECRET);
    }
    return req;
  }

  beforeAll(async () => {
    process.env.INTERNAL_SHARED_SECRET = 'test-internal-secret-avatar';
    await ensureContractEnv();
    tenantRepo = new PrismaTenantRepository(prisma);
    userRepo = new PrismaUserRepository(prisma);
    app = createIdentityApp({
      tenantRepo,
      userRepo,
      refreshTokenRepo: new PrismaRefreshTokenRepository(prisma),
      prisma,
    });
  });

  beforeEach(async () => {
    await truncateIdentityDb();
  });

  afterAll(async () => {
    if (origSecret !== undefined) {
      process.env.INTERNAL_SHARED_SECRET = origSecret;
    } else {
      delete process.env.INTERNAL_SHARED_SECRET;
    }
    await disconnectTestPrisma();
  });

  async function createTestTenant(id = 'tenant-avatar-real') {
    return tenantRepo.save({
      id,
      name: 'Resto Avatar Real',
      slug: `resto-avatar-${id}`,
      status: 'ACTIVE',
      operatingMode: 'hybrid',
      estimatedPrepMinutes: 18,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  it('la columna avatarUrl existe tras migración y un usuario existente sin avatarUrl queda intacto con avatarUrl: null', async () => {
    const tenant = await createTestTenant('tenant-avatar-col');

    const columns = await prisma.$queryRaw<Array<{ column_name: string; is_nullable: string }>>`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'User' AND column_name = 'avatarUrl'
    `;
    expect(columns).toHaveLength(1);
    expect(columns[0].is_nullable).toBe('YES');

    // Insertar usuario sin especificar avatarUrl (como fila preexistente antes de la migración)
    const created = await prisma.user.create({
      data: {
        id: 'user-preexisting',
        tenantId: tenant.id,
        email: 'legacy@resto.test',
        passwordHash: 'hashed_legacy',
        displayName: 'Usuario Preexistente',
        role: 'WAITER',
        status: 'ACTIVE',
      },
    });

    expect(created.avatarUrl).toBeNull();

    const fetched = await userRepo.findById(created.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.displayName).toBe('Usuario Preexistente');
    expect(fetched!.avatarUrl).toBeNull();
  });

  it('guarda un usuario con avatarUrl, lo lee de vuelta y lo actualiza a null en Postgres real', async () => {
    const tenant = await createTestTenant('tenant-avatar-crud');

    const saved = await userRepo.save({
      id: 'user-with-avatar',
      tenantId: tenant.id,
      email: 'carlos@resto.test',
      passwordHash: 'hashed_secret',
      displayName: 'Carlos',
      role: 'WAITER',
      status: 'ACTIVE',
      monitorKind: null,
      avatarUrl: '/v1/uploads/carlos.png',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    expect(saved.avatarUrl).toBe('/v1/uploads/carlos.png');

    const fromRepo = await userRepo.findById(saved.id);
    expect(fromRepo).not.toBeNull();
    expect(fromRepo!.avatarUrl).toBe('/v1/uploads/carlos.png');

    const fromDb = await prisma.user.findUnique({ where: { id: saved.id } });
    expect(fromDb).not.toBeNull();
    expect(fromDb!.avatarUrl).toBe('/v1/uploads/carlos.png');

    // Actualizar a null via HTTP PATCH /identity/users/:id
    const clearRes = await authRequest('patch', `/identity/users/${saved.id}`)
      .set('x-tenant-id', tenant.id)
      .set('x-user-id', 'admin-real')
      .set('x-user-role', 'ADMIN')
      .send({ avatarUrl: null });

    expect(clearRes.status).toBe(200);
    expect(clearRes.body.avatarUrl).toBeNull();

    const afterClearDb = await prisma.user.findUnique({ where: { id: saved.id } });
    expect(afterClearDb!.avatarUrl).toBeNull();

    // GET /identity/users devuelve avatarUrl: null
    const listRes = await authRequest('get', '/identity/users')
      .set('x-tenant-id', tenant.id)
      .set('x-user-id', 'admin-real')
      .set('x-user-role', 'ADMIN');

    expect(listRes.status).toBe(200);
    const listed = listRes.body.find((u: any) => u.id === saved.id);
    expect(listed).toBeDefined();
    expect(listed.avatarUrl).toBeNull();
  });
});
