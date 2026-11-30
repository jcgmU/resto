import crypto from 'crypto';
import {
  TableDTO,
  TableStatus,
  QrCodeResult,
  TableRepository,
  ZoneRepository,
  QrCodeGenerator,
  DomainError,
} from '@packages/shared-types';
import {
  normalizeTableLabel,
  parseCreateBatchInput,
  parseUpdateBatchInput,
  parseDeleteBatchInput,
  parseTableStatusInput,
  parseTableCapacityInput,
} from '../domain/tableBatch';

export const VALID_TABLE_STATUSES = ['AVAILABLE', 'DISABLED', 'active', 'inactive'] as const;

export function parseAndValidateTableStatus(status: unknown): 'active' | 'inactive' | null {
  return parseTableStatusInput(status);
}

async function assertZonesExist(
  zoneRepo: ZoneRepository | undefined,
  tenantId: string,
  zoneIds: Array<string | undefined>
): Promise<void> {
  if (!zoneRepo) return;
  const uniqueIds = Array.from(
    new Set(zoneIds.filter((z): z is string => typeof z === 'string' && z.length > 0))
  );
  for (const zoneId of uniqueIds) {
    const zone = await zoneRepo.findById(tenantId, zoneId);
    if (!zone) {
      throw new DomainError('VALIDATION_ERROR', `Zona ${zoneId} no encontrada`);
    }
  }
}

export class CreateTableUseCaseImpl {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly zoneRepo?: ZoneRepository
  ) {}

  async execute(input: {
    tenantId: string;
    label: unknown;
    zoneId?: unknown;
    capacity?: unknown;
    status?: TableStatus;
  }): Promise<TableDTO> {
    const { label, labelKey } = normalizeTableLabel(input.label);

    if (typeof input.zoneId !== 'string' || input.zoneId.trim() === '') {
      throw new DomainError('VALIDATION_ERROR', 'El zoneId es obligatorio');
    }
    const zoneId = input.zoneId.trim();

    await assertZonesExist(this.zoneRepo, input.tenantId, [zoneId]);

    let capacity = 4;
    if (input.capacity !== undefined) {
      capacity = parseTableCapacityInput(input.capacity);
    }

    let lifecycleStatus: 'active' | 'inactive' = 'active';
    if (input.status !== undefined) {
      const parsed = parseTableStatusInput(input.status);
      if (!parsed) {
        throw new DomainError('VALIDATION_ERROR', 'Estado de mesa inválido');
      }
      lifecycleStatus = parsed;
    }

    const tableId = `table-${crypto.randomUUID()}`;
    const qrKey = crypto.randomBytes(16).toString('hex');
    const createdAt = new Date().toISOString();

    const created = await this.tableRepo.createMany(input.tenantId, [
      {
        tableId,
        tenantId: input.tenantId,
        label,
        labelKey,
        status: lifecycleStatus,
        zoneId,
        capacity,
        qrKey,
        createdAt,
      },
    ]);

    return created[0];
  }
}

export class CreateTablesBatchUseCaseImpl {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly zoneRepo?: ZoneRepository
  ) {}

  async execute(input: { tenantId: string; body: unknown }): Promise<{ tables: TableDTO[] }> {
    const { items, zoneId, capacity, status } = parseCreateBatchInput(input.body);
    await assertZonesExist(this.zoneRepo, input.tenantId, [zoneId]);

    const createdAt = new Date().toISOString();
    const resolvedCapacity = capacity ?? 4;
    const resolvedStatus = status ?? 'active';

    const tablesToCreate = items.map(({ label, labelKey }) => ({
      tableId: `table-${crypto.randomUUID()}`,
      tenantId: input.tenantId,
      label,
      labelKey,
      status: resolvedStatus,
      zoneId,
      capacity: resolvedCapacity,
      qrKey: crypto.randomBytes(16).toString('hex'),
      createdAt,
    }));

    const tables = await this.tableRepo.createMany(input.tenantId, tablesToCreate);
    return { tables };
  }
}

export class UpdateTablesBatchUseCaseImpl {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly zoneRepo?: ZoneRepository
  ) {}

  async execute(input: { tenantId: string; body: unknown }): Promise<{ tables: TableDTO[] }> {
    const { updates } = parseUpdateBatchInput(input.body);
    await assertZonesExist(
      this.zoneRepo,
      input.tenantId,
      updates.map((u) => u.zoneId)
    );
    const tables = await this.tableRepo.updateMany(input.tenantId, updates);
    return { tables };
  }
}

export class UpdateSingleTableUseCaseImpl {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly zoneRepo?: ZoneRepository
  ) {}

  async execute(input: {
    tenantId: string;
    tableId: string;
    body: unknown;
  }): Promise<TableDTO> {
    const rawBody =
      typeof input.body === 'object' && input.body !== null && !Array.isArray(input.body)
        ? (input.body as Record<string, unknown>)
        : {};
    const { updates } = parseUpdateBatchInput({
      updates: [{ ...rawBody, tableId: input.tableId }],
    });
    await assertZonesExist(
      this.zoneRepo,
      input.tenantId,
      updates.map((u) => u.zoneId)
    );
    const tables = await this.tableRepo.updateMany(input.tenantId, updates);
    return tables[0];
  }
}

export class DeleteTablesBatchUseCaseImpl {
  constructor(private readonly tableRepo: TableRepository) {}

  async execute(input: {
    tenantId: string;
    body: unknown;
  }): Promise<{
    deleted: string[];
    failed: Array<{
      tableId: string;
      code: 'TABLE_HAS_ACTIVE_SESSION' | 'TABLE_HAS_ACTIVE_RESERVATION' | 'TABLE_NOT_FOUND';
    }>;
  }> {
    const { tableIds } = parseDeleteBatchInput(input.body);
    const nowIso = new Date().toISOString();

    const items = tableIds.map((tableId) => ({
      tableId,
      deletedAt: nowIso,
      newQrKey: crypto.randomBytes(16).toString('hex'),
    }));

    const result = await this.tableRepo.softDeleteMany(input.tenantId, items);

    if (result.deleted.length === 0) {
      throw new DomainError(
        'TABLES_NOT_DELETABLE',
        'None of the requested tables could be deleted',
        {
          deleted: result.deleted,
          failed: result.failed,
        }
      );
    }

    return {
      deleted: result.deleted,
      failed: result.failed,
    };
  }
}

export class DeleteSingleTableUseCaseImpl {
  constructor(private readonly tableRepo: TableRepository) {}

  async execute(input: {
    tenantId: string;
    tableId: string;
  }): Promise<{ success: true; message: string }> {
    const nowIso = new Date().toISOString();
    const result = await this.tableRepo.softDeleteMany(input.tenantId, [
      {
        tableId: input.tableId,
        deletedAt: nowIso,
        newQrKey: crypto.randomBytes(16).toString('hex'),
      },
    ]);

    if (result.deleted.length === 1) {
      return { success: true, message: 'Mesa eliminada' };
    }

    const failure = result.failed[0];
    if (failure?.code === 'TABLE_HAS_ACTIVE_SESSION') {
      throw new DomainError(
        'TABLE_HAS_ACTIVE_SESSION',
        'No se puede eliminar una mesa con sesión activa'
      );
    }
    if (failure?.code === 'TABLE_HAS_ACTIVE_RESERVATION') {
      throw new DomainError(
        'TABLE_HAS_ACTIVE_RESERVATION',
        'No se puede eliminar una mesa con reservas activas'
      );
    }
    throw new DomainError('TABLE_NOT_FOUND', `Mesa ${input.tableId} no encontrada`);
  }
}

export class GenerateTableQrUseCaseImpl {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly qrGenerator: QrCodeGenerator,
    private readonly baseUrl: string = 'http://localhost:3000'
  ) {}

  async execute(input: { tenantId: string; tableId: string }): Promise<QrCodeResult> {
    const table = await this.tableRepo.findById(input.tenantId, input.tableId);
    if (!table || table.status === 'deleted') {
      throw new DomainError('TABLE_NOT_FOUND', `Mesa ${input.tableId} no encontrada`);
    }

    const payloadUrl = `${this.baseUrl}/t/${input.tenantId}/${input.tableId}?k=${table.qrKey}`;
    return this.qrGenerator.generate(payloadUrl);
  }
}

export class RotateTableQrKeyUseCaseImpl {
  constructor(
    private readonly tableRepo: TableRepository,
    private readonly qrGenerator: QrCodeGenerator,
    private readonly baseUrl: string = 'http://localhost:3000'
  ) {}

  async execute(input: { tenantId: string; tableId: string }): Promise<QrCodeResult> {
    const table = await this.tableRepo.findById(input.tenantId, input.tableId);
    if (!table || table.status === 'deleted') {
      throw new DomainError('TABLE_NOT_FOUND', `Mesa ${input.tableId} no encontrada`);
    }

    const newKey = crypto.randomBytes(16).toString('hex');
    await this.tableRepo.save(input.tenantId, {
      ...table,
      qrKey: newKey,
    });

    const payloadUrl = `${this.baseUrl}/t/${input.tenantId}/${input.tableId}?k=${newKey}`;
    return this.qrGenerator.generate(payloadUrl);
  }
}
