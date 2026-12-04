import { DomainError, UserRole } from '@packages/shared-types';
import { InviteUserUseCaseImpl } from '../../src/application/InviteUser';
import {
  FakePasswordHasher,
  InMemoryUserRepository,
} from '../../src/infrastructure/fakes/InMemoryIdentityAdapters';

describe('InviteUser Q6 rules (ADR 2026-11-30)', () => {
  let userRepo: InMemoryUserRepository;
  let passwordHasher: FakePasswordHasher;
  let useCase: InviteUserUseCaseImpl;

  beforeEach(() => {
    userRepo = new InMemoryUserRepository();
    passwordHasher = new FakePasswordHasher();
    useCase = new InviteUserUseCaseImpl(userRepo, passwordHasher);
  });

  it('rechaza destino ADMIN con VALIDATION_ERROR', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        email: 'new-admin@resto.com',
        displayName: 'Admin Extra',
        role: 'ADMIN',
        password: 'password123',
      })
    ).rejects.toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' } as Partial<DomainError>)
    );
  });

  it('rechaza rol no permitido (CUSTOMER) con VALIDATION_ERROR', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        email: 'customer@resto.com',
        displayName: 'Cliente',
        role: 'CUSTOMER',
        password: 'password123',
      })
    ).rejects.toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' } as Partial<DomainError>)
    );
  });

  it.each<UserRole>(['MANAGER', 'STAFF', 'WAITER', 'CASHIER', 'MONITOR'])(
    'rechaza alta sin contraseña para rol %s (no crea INVITED)',
    async (role) => {
      await expect(
        useCase.execute({
          tenantId: 'tenant-1',
          email: `nopass-${role.toLowerCase()}@resto.com`,
          displayName: `Sin Pass ${role}`,
          role,
          monitorKind: role === 'MONITOR' ? 'kitchen' : undefined,
        })
      ).rejects.toThrow(
        expect.objectContaining({ code: 'VALIDATION_ERROR' } as Partial<DomainError>)
      );

      const created = await userRepo.findByEmail('tenant-1', `nopass-${role.toLowerCase()}@resto.com`);
      expect(created).toBeNull();
    }
  );

  it.each<UserRole>(['MANAGER', 'STAFF', 'WAITER', 'CASHIER', 'MONITOR'])(
    'rechaza contraseña menor a 8 caracteres para rol %s con VALIDATION_ERROR',
    async (role) => {
      await expect(
        useCase.execute({
          tenantId: 'tenant-1',
          email: `short-${role.toLowerCase()}@resto.com`,
          displayName: `Short ${role}`,
          role,
          password: '1234567',
          monitorKind: role === 'MONITOR' ? 'bar' : undefined,
        })
      ).rejects.toThrow(
        expect.objectContaining({ code: 'VALIDATION_ERROR' } as Partial<DomainError>)
      );
    }
  );

  it('rechaza MONITOR sin monitorKind o con monitorKind inválido con VALIDATION_ERROR', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        email: 'monitor-nokind@resto.com',
        displayName: 'Monitor Sin Tipo',
        role: 'MONITOR',
        password: 'password123',
      })
    ).rejects.toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' } as Partial<DomainError>)
    );

    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        email: 'monitor-badkind@resto.com',
        displayName: 'Monitor Inválido',
        role: 'MONITOR',
        password: 'password123',
        monitorKind: 'dessert',
      })
    ).rejects.toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' } as Partial<DomainError>)
    );
  });

  it('rechaza email duplicado a nivel global (en otro tenant y sin importar mayúsculas) con EMAIL_TAKEN', async () => {
    // 'user@resto.com' existe por defecto en tenant-default
    await expect(
      useCase.execute({
        tenantId: 'tenant-otro',
        email: 'USER@RESTO.COM',
        displayName: 'Clon Global',
        role: 'WAITER',
        password: 'password123',
      })
    ).rejects.toThrow(
      expect.objectContaining({ code: 'EMAIL_TAKEN' } as Partial<DomainError>)
    );
  });

  it.each<{ role: UserRole; monitorKind?: 'kitchen' | 'bar' }>([
    { role: 'MANAGER' },
    { role: 'STAFF' },
    { role: 'WAITER' },
    { role: 'CASHIER' },
    { role: 'MONITOR', monitorKind: 'kitchen' },
    { role: 'MONITOR', monitorKind: 'bar' },
  ])('crea usuario ACTIVE con password hasheado para rol permitido $role ($monitorKind)', async ({ role, monitorKind }) => {
    const email = `ok-${role.toLowerCase()}-${monitorKind || 'std'}@resto.com`;
    const user = await useCase.execute({
      tenantId: 'tenant-1',
      email,
      displayName: `Usuario ${role}`,
      role,
      password: 'password123',
      monitorKind,
    });

    expect(user.tenantId).toBe('tenant-1');
    expect(user.email).toBe(email);
    expect(user.role).toBe(role);
    expect(user.status).toBe('ACTIVE');
    expect(user.monitorKind).toBe(role === 'MONITOR' ? monitorKind : null);
    expect((user as any).passwordHash).toBeUndefined();

    const persisted = await userRepo.findWithPasswordByEmail('tenant-1', email);
    expect(persisted?.passwordHash).toBe('hashed_password123');
    expect(persisted?.status).toBe('ACTIVE');
  });
});
