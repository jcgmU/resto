import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createIdentityApp } from '../../src/app';
import {
  InMemoryTenantRepository,
  InMemoryUserRepository,
  InMemoryRefreshTokenRepository,
  FakePasswordHasher,
} from '../../src/infrastructure/fakes/InMemoryIdentityAdapters';
import { InviteUserUseCaseImpl } from '../../src/application/InviteUser';
import { ManageTeamUseCaseImpl } from '../../src/application/ManageTeam';

function user(id: string, role = 'WAITER') {
  return {
    id,
    tenantId: 't1',
    email: `${id}@t1.com`,
    displayName: id,
    role,
    status: 'ACTIVE',
    passwordHash: 'hashed_x',
    createdAt: new Date(),
    updatedAt: new Date(),
  } as any;
}

function setup() {
  const repo = new InMemoryUserRepository();
  repo.users = [user('admin-1', 'ADMIN'), user('w-1', 'WAITER'), user('mgr-1', 'MANAGER')];
  const refreshRepo = new InMemoryRefreshTokenRepository();
  const hasher = new FakePasswordHasher();
  const uc = new ManageTeamUseCaseImpl(repo, refreshRepo, hasher);
  const app = createIdentityApp({
    tenantRepo: new InMemoryTenantRepository(),
    userRepo: repo,
    refreshTokenRepo: refreshRepo,
    passwordHasher: hasher,
  });
  return { repo, uc, app };
}

const update = (uc: ManageTeamUseCaseImpl, avatarUrl: any) =>
  uc.updateUser({ tenantId: 't1', currentUserId: 'admin-1', targetUserId: 'w-1', avatarUrl });

describe('Foto de perfil (avatarUrl)', () => {
  test('el admin puede asignar una foto subida con /v1/uploads', async () => {
    const { uc } = setup();
    const updated = await update(uc, '/v1/uploads/foto-carlos.jpg');
    expect(updated.avatarUrl).toBe('/v1/uploads/foto-carlos.jpg');
  });

  test('acepta una URL https y permite quitarla con null', async () => {
    const { uc } = setup();
    expect((await update(uc, 'https://cdn.ejemplo.com/a.png')).avatarUrl).toBe('https://cdn.ejemplo.com/a.png');
    expect((await update(uc, null)).avatarUrl).toBeNull();
  });

  test.each(['javascript:alert(1)', 'data:text/html;base64,AAAA', 'foto.jpg', '  ', '/otra/ruta.png'])(
    'rechaza %p con VALIDATION_ERROR',
    async (value) => {
      const { uc } = setup();
      await expect(update(uc, value)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    }
  );

  test('editar solo el nombre no borra la foto existente', async () => {
    const { uc } = setup();
    await update(uc, '/v1/uploads/foto.jpg');
    const renamed = await uc.updateUser({
      tenantId: 't1',
      currentUserId: 'admin-1',
      targetUserId: 'w-1',
      displayName: 'Nuevo',
    });
    expect(renamed.avatarUrl).toBe('/v1/uploads/foto.jpg');
  });

  test('InviteUser guarda avatarUrl opcional', async () => {
    const uc = new InviteUserUseCaseImpl(new InMemoryUserRepository(), new FakePasswordHasher());
    const created = await uc.execute({
      tenantId: 't1',
      email: 'nuevo@t1.com',
      displayName: 'Nuevo',
      password: 'password123',
      role: 'WAITER',
      avatarUrl: '/v1/uploads/n.jpg',
    });
    expect(created.avatarUrl).toBe('/v1/uploads/n.jpg');
  });

  test('HTTP PATCH /identity/users/:id con /v1/uploads/x.png devuelve 200 y GET /identity/users incluye avatarUrl', async () => {
    const { app } = setup();

    const patchRes = await request(app)
      .patch('/identity/users/w-1')
      .set('x-tenant-id', 't1')
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'ADMIN')
      .send({ avatarUrl: '/v1/uploads/x.png' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.avatarUrl).toBe('/v1/uploads/x.png');

    const listRes = await request(app)
      .get('/identity/users')
      .set('x-tenant-id', 't1')
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'ADMIN');

    expect(listRes.status).toBe(200);
    const waiter = listRes.body.find((u: any) => u.id === 'w-1');
    const admin = listRes.body.find((u: any) => u.id === 'admin-1');
    expect(waiter.avatarUrl).toBe('/v1/uploads/x.png');
    expect(admin.avatarUrl ?? null).toBeNull();
  });

  test('HTTP PATCH /identity/users/:id con null quita la foto', async () => {
    const { app } = setup();

    await request(app)
      .patch('/identity/users/w-1')
      .set('x-tenant-id', 't1')
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'ADMIN')
      .send({ avatarUrl: '/v1/uploads/x.png' });

    const clearRes = await request(app)
      .patch('/identity/users/w-1')
      .set('x-tenant-id', 't1')
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'ADMIN')
      .send({ avatarUrl: null });

    expect(clearRes.status).toBe(200);
    expect(clearRes.body.avatarUrl).toBeNull();
  });

  test('HTTP PATCH /identity/users/:id con un número devuelve 400 VALIDATION_ERROR', async () => {
    const { app } = setup();

    const res = await request(app)
      .patch('/identity/users/w-1')
      .set('x-tenant-id', 't1')
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'ADMIN')
      .send({ avatarUrl: 12345 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('HTTP PATCH /identity/users/:id con texto inválido (ni ruta válida ni URL) devuelve 400 VALIDATION_ERROR', async () => {
    const { app } = setup();

    const res = await request(app)
      .patch('/identity/users/w-1')
      .set('x-tenant-id', 't1')
      .set('x-user-id', 'admin-1')
      .set('x-user-role', 'ADMIN')
      .send({ avatarUrl: 'no-es-ruta-ni-url' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test.each(['MANAGER', 'WAITER'])(
    'HTTP PATCH /identity/users/:id con rol %s no puede cambiar la foto de otro usuario -> 403 FORBIDDEN',
    async (role) => {
      const { app } = setup();

      const res = await request(app)
        .patch('/identity/users/w-1')
        .set('x-tenant-id', 't1')
        .set('x-user-id', role === 'MANAGER' ? 'mgr-1' : 'other-waiter')
        .set('x-user-role', role)
        .send({ avatarUrl: '/v1/uploads/x.png' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  );

  test('migración nueva añade la columna avatarUrl sin tocar datos', () => {
    const dir = path.resolve(__dirname, '../../prisma/migrations');
    const sqls = fs
      .readdirSync(dir)
      .filter((d) => fs.statSync(path.join(dir, d)).isDirectory())
      .map((d) => fs.readFileSync(path.join(dir, d, 'migration.sql'), 'utf8'));
    const add = sqls.find((s) => /ALTER TABLE "User" ADD COLUMN\s+"avatarUrl" TEXT/i.test(s));
    expect(add).toBeDefined();
    expect(add).not.toMatch(/DROP|DELETE|UPDATE/i);
  });
});
