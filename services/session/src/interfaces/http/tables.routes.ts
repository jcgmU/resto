import { Router, Request, Response, NextFunction } from 'express';
import { requireStaffRole } from './middleware/requireStaffRole';
import {
  CreateTableUseCaseImpl,
  CreateTablesBatchUseCaseImpl,
  UpdateTablesBatchUseCaseImpl,
  UpdateSingleTableUseCaseImpl,
  DeleteTablesBatchUseCaseImpl,
  DeleteSingleTableUseCaseImpl,
  GenerateTableQrUseCaseImpl,
  RotateTableQrKeyUseCaseImpl,
} from '../../application/TableUseCases';
import {
  TableDTO,
  TableEffectiveStatus,
  TableLifecycle,
  TableRepository,
  TableSessionRepository,
  ZoneRepository,
  ReservationRepository,
} from '@packages/shared-types';
import { config } from '../../config';
import { isSameRestaurantDay } from '../../domain/restaurantTime';

function isToday(isoDateString: string, now: Date, timeZone: string): boolean {
  return isSameRestaurantDay(isoDateString, now, timeZone);
}

function deriveLifecycle(rawStatus: string | undefined): TableLifecycle {
  const normalized = (rawStatus || '').trim();
  const upper = normalized.toUpperCase();
  if (normalized === 'deleted' || upper === 'DELETED') return 'deleted';
  if (normalized === 'inactive' || upper === 'INACTIVE' || upper === 'DISABLED') return 'inactive';
  return 'active';
}

function formatTableResponse(
  table: TableDTO,
  occupiedTableIds: Set<string>,
  todayReservedTableIds: Set<string>
): TableDTO & { status: TableEffectiveStatus; lifecycle: TableLifecycle; capacity: number } {
  const lifecycle = deriveLifecycle(table.lifecycle ?? table.status);
  const rawUpper = (table.status || '').toUpperCase();

  let status: TableEffectiveStatus;
  if (lifecycle === 'inactive') {
    status = 'DISABLED';
  } else if (occupiedTableIds.has(table.tableId) || rawUpper === 'OCCUPIED') {
    status = 'OCCUPIED';
  } else if (todayReservedTableIds.has(table.tableId) || rawUpper === 'RESERVED') {
    status = 'RESERVED';
  } else {
    status = 'AVAILABLE';
  }

  return {
    ...table,
    status,
    lifecycle,
    capacity: table.capacity ?? 4,
  };
}

export function createTablesRouter(deps: {
  tableRepo: TableRepository;
  createTableUseCase: CreateTableUseCaseImpl;
  createTablesBatchUseCase?: CreateTablesBatchUseCaseImpl;
  updateTablesBatchUseCase?: UpdateTablesBatchUseCaseImpl;
  updateSingleTableUseCase?: UpdateSingleTableUseCaseImpl;
  deleteTablesBatchUseCase?: DeleteTablesBatchUseCaseImpl;
  deleteSingleTableUseCase?: DeleteSingleTableUseCaseImpl;
  generateTableQrUseCase: GenerateTableQrUseCaseImpl;
  rotateTableQrKeyUseCase: RotateTableQrKeyUseCaseImpl;
  sessionRepo?: TableSessionRepository;
  zoneRepo?: ZoneRepository;
  reservationRepo?: ReservationRepository;
  now?: () => Date;
  restaurantTimezone?: string;
}): Router {
  const router = Router();
  const {
    tableRepo,
    createTableUseCase,
    generateTableQrUseCase,
    rotateTableQrKeyUseCase,
    sessionRepo,
    zoneRepo,
    reservationRepo,
  } = deps;
  const getNow = deps.now ?? (() => new Date());
  const restaurantTimezone = deps.restaurantTimezone ?? config.RESTAURANT_TIMEZONE;

  const createTablesBatchUseCase =
    deps.createTablesBatchUseCase ?? new CreateTablesBatchUseCaseImpl(tableRepo, zoneRepo);
  const updateTablesBatchUseCase =
    deps.updateTablesBatchUseCase ?? new UpdateTablesBatchUseCaseImpl(tableRepo, zoneRepo);
  const updateSingleTableUseCase =
    deps.updateSingleTableUseCase ?? new UpdateSingleTableUseCaseImpl(tableRepo, zoneRepo);
  const deleteTablesBatchUseCase =
    deps.deleteTablesBatchUseCase ?? new DeleteTablesBatchUseCaseImpl(tableRepo);
  const deleteSingleTableUseCase =
    deps.deleteSingleTableUseCase ?? new DeleteSingleTableUseCaseImpl(tableRepo);

  async function enrichTables(tenantId: string, tables: TableDTO[]) {
    const liveTables = tables.filter((t) => deriveLifecycle(t.lifecycle ?? t.status) !== 'deleted');
    if (liveTables.length === 0) return [];

    let todayReservedTableIds = new Set<string>();
    if (reservationRepo) {
      const reservations = await reservationRepo.listByTenant(tenantId, { status: 'active' });
      const currentNow = getNow();
      todayReservedTableIds = new Set(
        reservations
          .filter((r) => isToday(r.reservedFor, currentNow, restaurantTimezone))
          .map((r) => r.tableId)
      );
    }

    const occupiedTableIds = new Set<string>();
    if (sessionRepo) {
      const activeChecks = await Promise.all(
        liveTables.map(async (table) => {
          const activeSession = await sessionRepo.findActiveByTable(tenantId, table.tableId);
          return { tableId: table.tableId, isActive: Boolean(activeSession) };
        })
      );
      for (const check of activeChecks) {
        if (check.isActive) {
          occupiedTableIds.add(check.tableId);
        }
      }
    }

    return liveTables.map((t) => formatTableResponse(t, occupiedTableIds, todayReservedTableIds));
  }

  // POST /tables/batch/delete -> admin/manager (declarada ANTES de /:tableId)
  router.post(
    '/batch/delete',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const result = await deleteTablesBatchUseCase.execute({
          tenantId,
          body: req.body,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /tables/batch -> admin/manager (declarada ANTES de /:tableId)
  router.post(
    '/batch',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const result = await createTablesBatchUseCase.execute({
          tenantId,
          body: req.body,
        });
        const tables = result.tables.map((t) => formatTableResponse(t, new Set(), new Set()));
        res.status(201).json({ tables });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /tables/batch -> admin/manager (declarada ANTES de /:tableId)
  router.patch(
    '/batch',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const result = await updateTablesBatchUseCase.execute({
          tenantId,
          body: req.body,
        });
        const tables = await enrichTables(tenantId, result.tables);
        res.status(200).json({ tables });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /tables -> admin/manager
  router.post(
    '/',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const created = await createTableUseCase.execute({
          tenantId,
          label: req.body?.label,
          zoneId: req.body?.zoneId,
          capacity: req.body?.capacity,
          status: req.body?.status,
        });
        res.status(201).json(formatTableResponse(created, new Set(), new Set()));
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /tables -> staff (ADMIN, MANAGER, STAFF, WAITER, CASHIER; MONITOR recibe proyección mínima { tableId, label })
  router.get(
    '/',
    requireStaffRole(['staff', 'manager', 'admin', 'waiter', 'cashier', 'monitor']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const list = await tableRepo.listByTenant(tenantId);
        if (res.locals.staffRole === 'monitor') {
          const minimal = list
            .filter((t) => deriveLifecycle(t.lifecycle ?? t.status) !== 'deleted')
            .map((t) => ({ tableId: t.tableId, label: t.label }));
          return res.status(200).json(minimal);
        }
        const enriched = await enrichTables(tenantId, list);
        res.status(200).json(enriched);
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /tables/:tableId -> admin/manager
  router.patch(
    '/:tableId',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const updated = await updateSingleTableUseCase.execute({
          tenantId,
          tableId: req.params.tableId,
          body: req.body,
        });
        const [enriched] = await enrichTables(tenantId, [updated]);
        res.status(200).json(enriched);
      } catch (err) {
        next(err);
      }
    }
  );

  // DELETE /tables/:tableId -> admin/manager (soft delete via softDeleteMany)
  router.delete(
    '/:tableId',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const result = await deleteSingleTableUseCase.execute({
          tenantId,
          tableId: req.params.tableId,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /tables/:tableId/qr -> staff
  router.get(
    '/:tableId/qr',
    requireStaffRole(['staff', 'manager', 'admin', 'waiter']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const qr = await generateTableQrUseCase.execute({
          tenantId,
          tableId: req.params.tableId,
        });
        res.status(200).json(qr);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /tables/:tableId/qr/rotate -> admin/manager
  router.post(
    '/:tableId/qr/rotate',
    requireStaffRole(['admin', 'manager']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const tenantId = req.headers['x-tenant-id'] as string;
        const qr = await rotateTableQrKeyUseCase.execute({
          tenantId,
          tableId: req.params.tableId,
        });
        res.status(200).json(qr);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
