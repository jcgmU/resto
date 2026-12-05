import express from 'express';
import { errorHandler } from './interfaces/http/middleware/errorHandler';
import { createTablesRouter } from './interfaces/http/tables.routes';
import { createSessionsRouter } from './interfaces/http/sessions.routes';
import { createZonesRouter } from './interfaces/http/zones.routes';
import { createReservationsRouter } from './interfaces/http/reservations.routes';
import {
  CreateTableUseCaseImpl,
  CreateTablesBatchUseCaseImpl,
  UpdateTablesBatchUseCaseImpl,
  UpdateSingleTableUseCaseImpl,
  DeleteTablesBatchUseCaseImpl,
  DeleteSingleTableUseCaseImpl,
  GenerateTableQrUseCaseImpl,
  RotateTableQrKeyUseCaseImpl,
} from './application/TableUseCases';
import {
  OpenTableSessionUseCaseImpl,
  StaffOpenSessionUseCaseImpl,
  CloseTableSessionUseCaseImpl,
  GetTableSessionUseCaseImpl,
  ListTableSessionsUseCaseImpl,
  RequestBillSessionUseCaseImpl,
  ReopenBillSessionUseCaseImpl,
  MoveTableSessionUseCaseImpl,
} from './application/SessionUseCases';
import Redis from 'ioredis';
import {
  TableRepository,
  TableSessionRepository,
  ZoneRepository,
  ReservationRepository,
  IdentitySettingsPort,
} from '@packages/shared-types';
import { HttpIdentitySettingsAdapter } from './infrastructure/identity/HttpIdentitySettingsAdapter';
import { RedisTableRepository } from './infrastructure/redis/RedisTableRepository';
import { RedisTableSessionRepository } from './infrastructure/redis/RedisTableSessionRepository';
import { RedisZoneRepository } from './infrastructure/redis/RedisZoneRepository';
import { RedisReservationRepository } from './infrastructure/redis/RedisReservationRepository';
import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryZoneRepository,
  InMemoryReservationRepository,
} from './infrastructure/fakes/InMemorySessionAdapters';
import { JwtGuestTokenIssuer } from './infrastructure/security/JwtGuestTokenIssuer';
import { QrcodeGeneratorAdapter } from './infrastructure/qr/QrcodeGeneratorAdapter';
import { internalAuthMiddleware } from './interfaces/http/internalAuth.middleware';
import { config } from './config';

import { HttpOrderingServiceCallAdapter } from './infrastructure/ordering/HttpOrderingServiceCallAdapter';
import { OrderingServiceCallPort } from './domain/orderingPorts';
import { SessionEventPublisherPort } from './domain/events';
import { RedisSessionEventPublisher } from './infrastructure/redis/RedisSessionEventPublisher';

export interface SessionAppDeps {
  tableRepo?: TableRepository;
  sessionRepo?: TableSessionRepository;
  zoneRepo?: ZoneRepository;
  reservationRepo?: ReservationRepository;
  identitySettings?: IdentitySettingsPort;
  orderingServiceCall?: OrderingServiceCallPort;
  eventPublisher?: SessionEventPublisherPort;
  redis?: Redis;
  now?: () => Date;
  restaurantTimezone?: string;
}

let defaultRedisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!defaultRedisClient) {
    defaultRedisClient = new Redis(config.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      retryStrategy(times) {
        if (times > 5) return null;
        return Math.min(times * 50, 500);
      },
    });
  }
  return defaultRedisClient;
}

export async function closeDefaultSessionAppConnections(): Promise<void> {
  if (defaultRedisClient) {
    defaultRedisClient.disconnect();
    defaultRedisClient = null;
  }
}

export function createSessionApp(deps?: SessionAppDeps): express.Application {
  const app: express.Application = express();
  app.use(express.json());

  const redis = deps?.redis || ((deps?.tableRepo && deps?.sessionRepo) ? null : getRedisClient());

  // Health
  app.get('/health', async (_req, res) => {
    try {
      if (redis) {
        await redis.ping();
      }
      res.status(200).json({ status: 'ok', redis: 'up' });
    } catch {
      res.status(503).json({ status: 'error', redis: 'down' });
    }
  });

  app.use(internalAuthMiddleware);

  const restaurantTimezone = deps?.restaurantTimezone ?? config.RESTAURANT_TIMEZONE;
  const now = deps?.now;

  const tableRepo: TableRepository =
    deps?.tableRepo || (redis ? new RedisTableRepository(redis) : new InMemoryTableRepository());
  const sessionRepo: TableSessionRepository =
    deps?.sessionRepo || (redis ? new RedisTableSessionRepository(redis) : new InMemoryTableSessionRepository());
  const zoneRepo: ZoneRepository =
    deps?.zoneRepo || (redis ? new RedisZoneRepository(redis) : new InMemoryZoneRepository());
  const reservationRepo: ReservationRepository =
    deps?.reservationRepo ||
    (redis
      ? new RedisReservationRepository(redis, restaurantTimezone)
      : new InMemoryReservationRepository(restaurantTimezone));

  if (tableRepo instanceof InMemoryTableRepository) {
    tableRepo.setSessionRepository(sessionRepo);
    tableRepo.setReservationRepository(reservationRepo);
  }

  const tokenIssuer = new JwtGuestTokenIssuer(config.JWT_SECRET);
  const qrGenerator = new QrcodeGeneratorAdapter();

  const createTableUseCase = new CreateTableUseCaseImpl(tableRepo, zoneRepo);
  const createTablesBatchUseCase = new CreateTablesBatchUseCaseImpl(tableRepo, zoneRepo);
  const updateTablesBatchUseCase = new UpdateTablesBatchUseCaseImpl(tableRepo, zoneRepo);
  const updateSingleTableUseCase = new UpdateSingleTableUseCaseImpl(tableRepo, zoneRepo);
  const deleteTablesBatchUseCase = new DeleteTablesBatchUseCaseImpl(tableRepo);
  const deleteSingleTableUseCase = new DeleteSingleTableUseCaseImpl(tableRepo);
  const generateTableQrUseCase = new GenerateTableQrUseCaseImpl(
    tableRepo,
    qrGenerator,
    config.PWA_BASE_URL
  );
  const rotateTableQrKeyUseCase = new RotateTableQrKeyUseCaseImpl(
    tableRepo,
    qrGenerator,
    config.PWA_BASE_URL
  );

  const identitySettings =
    deps?.identitySettings || new HttpIdentitySettingsAdapter(config.IDENTITY_INTERNAL_URL);

  const orderingServiceCall =
    deps?.orderingServiceCall || new HttpOrderingServiceCallAdapter(config.ORDERING_INTERNAL_URL);

  const eventPublisher =
    deps?.eventPublisher || (redis ? new RedisSessionEventPublisher(redis) : undefined);

  const openTableSessionUseCase = new OpenTableSessionUseCaseImpl(
    sessionRepo,
    tableRepo,
    tokenIssuer,
    config.SESSION_TTL_SECONDS,
    reservationRepo,
    identitySettings,
    eventPublisher
  );
  const staffOpenSessionUseCase = new StaffOpenSessionUseCaseImpl(
    sessionRepo,
    tableRepo,
    config.SESSION_TTL_SECONDS,
    eventPublisher
  );
  const closeTableSessionUseCase = new CloseTableSessionUseCaseImpl(sessionRepo, eventPublisher);
  const getTableSessionUseCase = new GetTableSessionUseCaseImpl(sessionRepo);
  const listTableSessionsUseCase = new ListTableSessionsUseCaseImpl(sessionRepo);
  const requestBillSessionUseCase = new RequestBillSessionUseCaseImpl(
    sessionRepo,
    orderingServiceCall,
    eventPublisher,
    config.SESSION_TTL_SECONDS
  );
  const reopenBillSessionUseCase = new ReopenBillSessionUseCaseImpl(sessionRepo, eventPublisher);
  const moveTableSessionUseCase = new MoveTableSessionUseCaseImpl(
    sessionRepo,
    tableRepo,
    reservationRepo,
    eventPublisher
  );

  // Mount routers
  app.use(
    '/zones',
    createZonesRouter({
      zoneRepo,
      tableRepo,
    })
  );

  app.use(
    '/reservations',
    createReservationsRouter({
      reservationRepo,
      tableRepo,
      sessionRepo,
    })
  );

  app.use(
    '/tables',
    createTablesRouter({
      tableRepo,
      createTableUseCase,
      createTablesBatchUseCase,
      updateTablesBatchUseCase,
      updateSingleTableUseCase,
      deleteTablesBatchUseCase,
      deleteSingleTableUseCase,
      generateTableQrUseCase,
      rotateTableQrKeyUseCase,
      sessionRepo,
      zoneRepo,
      reservationRepo,
      now,
      restaurantTimezone,
    })
  );

  const sessionsRouter = createSessionsRouter({
    openTableSessionUseCase,
    staffOpenSessionUseCase,
    closeTableSessionUseCase,
    getTableSessionUseCase,
    listTableSessionsUseCase,
    requestBillSessionUseCase,
    reopenBillSessionUseCase,
    moveTableSessionUseCase,
  });

  app.use('/sessions', sessionsRouter);

  // Error handling
  app.use(errorHandler);

  return app;
}
