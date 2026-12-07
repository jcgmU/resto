import { parseAvatarUrl } from './avatarUrl';
import {
  UserRepository,
  RefreshTokenRepository,
  PasswordHasher,
  UserDTO,
  UserRole,
  MonitorKind,
  DomainError,
} from '@packages/shared-types';

const ALLOWED_TEAM_ROLES: readonly UserRole[] = [
  'MANAGER',
  'STAFF',
  'WAITER',
  'MONITOR',
  'CASHIER',
];

export class ManageTeamUseCaseImpl {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly refreshTokenRepo: RefreshTokenRepository,
    private readonly passwordHasher: PasswordHasher
  ) {}

  async listUsers(tenantId: string): Promise<UserDTO[]> {
    return this.userRepo.listByTenant(tenantId);
  }

  async updateUser(input: {
    tenantId: string;
    currentUserId: string;
    targetUserId: string;
    displayName?: string;
    role?: UserRole | string;
    monitorKind?: MonitorKind | string | null;
    avatarUrl?: string | null;
  }): Promise<UserDTO> {
    const avatarUrl = parseAvatarUrl(input.avatarUrl);
    const userWithHash =
      (await this.userRepo.findWithPasswordById?.(input.targetUserId)) ||
      ((await this.userRepo.findById(input.targetUserId)) as (UserDTO & { passwordHash: string }) | null);

    if (!userWithHash || userWithHash.tenantId !== input.tenantId) {
      throw new DomainError('NOT_FOUND', 'Usuario no encontrado');
    }

    let nextRole: UserRole = userWithHash.role;
    if (input.role !== undefined) {
      if (input.targetUserId === input.currentUserId) {
        throw new DomainError('FORBIDDEN', 'El administrador no puede cambiar su propio rol');
      }
      const normalizedRole = (
        typeof input.role === 'string' ? input.role.trim().toUpperCase() : input.role
      ) as UserRole;
      if (!normalizedRole || !ALLOWED_TEAM_ROLES.includes(normalizedRole)) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'Rol debe ser MANAGER, STAFF, WAITER, MONITOR o CASHIER'
        );
      }
      nextRole = normalizedRole;
    }

    let nextMonitorKind: MonitorKind | null = null;
    if (nextRole === 'MONITOR') {
      const candidateKind =
        input.monitorKind !== undefined ? input.monitorKind : userWithHash.monitorKind;
      if (!candidateKind || (candidateKind !== 'kitchen' && candidateKind !== 'bar')) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'El tipo de monitor (kitchen o bar) es obligatorio para el rol MONITOR'
        );
      }
      nextMonitorKind = candidateKind;
    }

    const updatedUser: UserDTO & { passwordHash: string } = {
      ...userWithHash,
      displayName:
        input.displayName !== undefined ? input.displayName.trim() : userWithHash.displayName,
      role: nextRole,
      monitorKind: nextMonitorKind,
      avatarUrl: avatarUrl !== undefined ? avatarUrl : userWithHash.avatarUrl ?? null,
      updatedAt: new Date(),
    };

    if (!updatedUser.displayName) {
      throw new DomainError('VALIDATION_ERROR', 'El nombre es requerido');
    }

    return this.userRepo.save(updatedUser);
  }

  async setStatus(input: {
    tenantId: string;
    currentUserId: string;
    targetUserId: string;
    status: 'ACTIVE' | 'DISABLED';
  }): Promise<UserDTO> {
    const userWithHash =
      (await this.userRepo.findWithPasswordById?.(input.targetUserId)) ||
      ((await this.userRepo.findById(input.targetUserId)) as (UserDTO & { passwordHash: string }) | null);

    if (!userWithHash || userWithHash.tenantId !== input.tenantId) {
      throw new DomainError('NOT_FOUND', 'Usuario no encontrado');
    }

    if (input.targetUserId === input.currentUserId && input.status === 'DISABLED') {
      throw new DomainError('FORBIDDEN', 'El administrador no puede desactivarse a sí mismo');
    }

    const updatedUser = {
      ...userWithHash,
      status: input.status,
      updatedAt: new Date(),
    };

    if (input.status === 'DISABLED') {
      await this.refreshTokenRepo.revokeAllForUser?.(input.targetUserId);
    }

    return this.userRepo.save(updatedUser);
  }

  async resetPassword(input: {
    tenantId: string;
    targetUserId: string;
    newPassword?: string;
  }): Promise<{ message: string; password?: string }> {
    const userWithHash =
      (await this.userRepo.findWithPasswordById?.(input.targetUserId)) ||
      ((await this.userRepo.findById(input.targetUserId)) as (UserDTO & { passwordHash: string }) | null);

    if (!userWithHash || userWithHash.tenantId !== input.tenantId) {
      throw new DomainError('NOT_FOUND', 'Usuario no encontrado');
    }

    const passwordToSet =
      input.newPassword !== undefined
        ? input.newPassword
        : `Resto${Math.floor(100000 + Math.random() * 900000)}!`;
    if (
      typeof passwordToSet !== 'string' ||
      !passwordToSet.trim() ||
      passwordToSet.length < 8
    ) {
      throw new DomainError('VALIDATION_ERROR', 'Password must be at least 8 characters');
    }

    const passwordHash = await this.passwordHasher.hash(passwordToSet);
    await this.userRepo.save({
      ...userWithHash,
      passwordHash,
      updatedAt: new Date(),
    });

    await this.refreshTokenRepo.revokeAllForUser?.(input.targetUserId);

    return { message: 'Contraseña restablecida exitosamente', password: passwordToSet };
  }
}
