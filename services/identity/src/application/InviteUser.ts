import { parseAvatarUrl } from './avatarUrl';
import {
  InviteUserUseCase,
  InviteUserInput,
  UserDTO,
  UserRepository,
  PasswordHasher,
  UserRole,
  MonitorKind,
  DomainError,
} from '@packages/shared-types';
import { FakePasswordHasher } from '../infrastructure/fakes/InMemoryIdentityAdapters';

const ALLOWED_INVITE_ROLES: readonly UserRole[] = [
  'MANAGER',
  'STAFF',
  'WAITER',
  'MONITOR',
  'CASHIER',
];

export class InviteUserUseCaseImpl implements InviteUserUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly passwordHasher: PasswordHasher = new FakePasswordHasher()
  ) {}

  async execute(input: InviteUserInput): Promise<UserDTO> {
    if (!input || !input.email || typeof input.email !== 'string' || !input.email.trim()) {
      throw new DomainError('VALIDATION_ERROR', 'El email es obligatorio');
    }
    if (!input.displayName || typeof input.displayName !== 'string' || !input.displayName.trim()) {
      throw new DomainError('VALIDATION_ERROR', 'Display name is required');
    }

    const role = (
      typeof input.role === 'string' ? input.role.trim().toUpperCase() : input.role
    ) as UserRole;
    if (!role || !ALLOWED_INVITE_ROLES.includes(role)) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Role must be MANAGER, STAFF, WAITER, MONITOR or CASHIER'
      );
    }

    if (role === 'MONITOR') {
      if (!input.monitorKind || !['kitchen', 'bar'].includes(input.monitorKind)) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'El tipo de monitor (kitchen o bar) es obligatorio para el rol MONITOR'
        );
      }
    }

    if (
      !input.password ||
      typeof input.password !== 'string' ||
      !input.password.trim() ||
      input.password.length < 8
    ) {
      throw new DomainError('VALIDATION_ERROR', 'Password must be at least 8 characters');
    }

    const email = input.email.trim().toLowerCase();
    const existing = await this.userRepo.findByEmail('', email);
    if (existing) {
      throw new DomainError('EMAIL_TAKEN', 'El email ya está registrado');
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const userId = `user-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const savedUser = await this.userRepo.save({
      id: userId,
      tenantId: input.tenantId,
      email,
      displayName: input.displayName.trim(),
      role,
      status: 'ACTIVE',
      passwordHash,
      monitorKind: role === 'MONITOR' ? (input.monitorKind as MonitorKind) : null,
      avatarUrl: parseAvatarUrl(input.avatarUrl) ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { passwordHash: _hash, ...userDto } = savedUser as UserDTO & { passwordHash?: string };
    return userDto;
  }
}
