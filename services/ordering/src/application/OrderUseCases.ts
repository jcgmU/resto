import { randomUUID } from 'crypto';
import {
  CancelOrderUseCase,
  CatalogValidationPort,
  CartItemDTO,
  CartRepository,
  ConfirmOrderUseCase,
  EventPublisher,
  ExpectedOrderState,
  GetOrderHistoryUseCase,
  GetOrderUseCase,
  ListSessionOrdersUseCase,
  ListTenantOrdersUseCase,
  OrderDTO,
  OrderRepository,
  OrderStatus,
  PaymentRepository,
  SessionServicePort,
  UpdateOrderDelayUseCase,
  IdentitySettingsPort,
} from '@packages/shared-types';
import {
  CartBusyError,
  CartEmptyError,
  ForbiddenError,
  OrderNotFoundError,
  InvalidStatusTransitionError,
  OrderStatusConflictError,
  SessionNotOrderableError,
  ValidationError,
  OrderAlreadyTerminalError,
  SessionNotActiveError,
} from '../domain/errors';
import { canTransition } from '../domain/orderStatusMachine';
import { validateAndPriceCart } from '../domain/pricing';
import { assertSessionActive, OrderingSessionPort } from '../domain/sessionValidation';
import { deriveEffectiveTableId } from './sessionGuard';
import { TransactionCoordinator } from './ports/TransactionCoordinator';
import { config } from '../config';
import {
  isOperationInFlight,
  markOperationInFlight,
  markOperationFinished,
} from './ports/CartReservationPort';

export class OrderUseCases {
  constructor(
    private readonly orderRepo: OrderRepository,
    private readonly cartRepo: CartRepository,
    private readonly catalogValidation: CatalogValidationPort,
    private readonly eventPublisher?: EventPublisher,
    private readonly paymentRepo?: PaymentRepository,
    private readonly sessionService?: OrderingSessionPort | SessionServicePort,
    private readonly txCoordinator?: TransactionCoordinator,
    private readonly identitySettings?: IdentitySettingsPort
  ) {}

  private async withStatusConflictRetry<T>(operation: () => Promise<T>): Promise<T> {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await operation();
      } catch (err: any) {
        const isConflict =
          err instanceof OrderStatusConflictError || err?.code === 'ORDER_STATUS_CONFLICT';
        if (isConflict && attempt < maxAttempts) {
          continue;
        }
        throw err;
      }
    }
    throw new OrderStatusConflictError();
  }

  updateOrderStatus = {
    execute: async (input: {
      tenantId: string;
      orderId: string;
      status: OrderStatus;
      destination?: 'kitchen' | 'bar';
      requesterRole?: string;
    }): Promise<OrderDTO> => {
      if (input.status === 'CANCELLED' && input.requesterRole) {
        const normalizedRole = input.requesterRole.trim().toLowerCase();
        if (normalizedRole !== 'admin' && normalizedRole !== 'manager') {
          throw new ForbiddenError('Solo manager o admin pueden cancelar órdenes');
        }
      }

      const STATUS_RANK: Record<string, number> = {
        PLACED: 1,
        IN_KITCHEN: 2,
        READY: 3,
        DELIVERED: 4,
        CANCELLED: 99,
      };

      const { updated, previousStatus } = await this.withStatusConflictRetry(async () => {
        const order = await this.orderRepo.findById(input.tenantId, input.orderId);
        if (!order) {
          throw new OrderNotFoundError();
        }

        if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
          throw new InvalidStatusTransitionError();
        }

        const hasKitchen = order.items.some((i) => (i.destination || 'kitchen') === 'kitchen');
        const hasBar = order.items.some((i) => i.destination === 'bar');

        let targetKitchenStatus = hasKitchen ? order.kitchenStatus || order.status : undefined;
        let targetBarStatus = hasBar ? order.barStatus || order.status : undefined;

        if (input.destination === 'kitchen') {
          if (!hasKitchen) {
            throw new InvalidStatusTransitionError();
          }
          const currentDestStatus = targetKitchenStatus || 'PLACED';
          if (!canTransition(currentDestStatus, input.status)) {
            throw new InvalidStatusTransitionError();
          }
          targetKitchenStatus = input.status;
        } else if (input.destination === 'bar') {
          if (!hasBar) {
            throw new InvalidStatusTransitionError();
          }
          const currentDestStatus = targetBarStatus || 'PLACED';
          if (!canTransition(currentDestStatus, input.status)) {
            throw new InvalidStatusTransitionError();
          }
          targetBarStatus = input.status;
        } else {
          if (!canTransition(order.status, input.status)) {
            throw new InvalidStatusTransitionError();
          }
          const targetRank = STATUS_RANK[input.status] ?? 0;
          if (hasKitchen && targetRank > (STATUS_RANK[targetKitchenStatus || 'PLACED'] ?? 0)) {
            targetKitchenStatus = input.status;
          }
          if (hasBar && targetRank > (STATUS_RANK[targetBarStatus || 'PLACED'] ?? 0)) {
            targetBarStatus = input.status;
          }
        }

        let computedGlobalStatus: OrderStatus = input.status;
        if (input.status === 'CANCELLED') {
          computedGlobalStatus = 'CANCELLED';
        } else {
          const activeStatuses: OrderStatus[] = [];
          if (hasKitchen && targetKitchenStatus) activeStatuses.push(targetKitchenStatus);
          if (hasBar && targetBarStatus) activeStatuses.push(targetBarStatus);

          if (activeStatuses.length > 0) {
            activeStatuses.sort((a, b) => (STATUS_RANK[a] ?? 0) - (STATUS_RANK[b] ?? 0));
            computedGlobalStatus = activeStatuses[0];
          } else {
            computedGlobalStatus = input.status;
          }
        }

        const expectedState: ExpectedOrderState = {
          status: order.status,
          kitchenStatus: order.kitchenStatus ?? null,
          barStatus: order.barStatus ?? null,
        };

        const persisted =
          input.status === 'CANCELLED'
            ? await this.orderRepo.cancel(input.tenantId, input.orderId, new Date(), expectedState)
            : await this.orderRepo.updateStatus(
                input.tenantId,
                input.orderId,
                computedGlobalStatus,
                new Date(),
                {
                  kitchenStatus: targetKitchenStatus,
                  barStatus: targetBarStatus,
                },
                expectedState
              );

        return { updated: persisted, previousStatus: order.status };
      });

      if (this.eventPublisher) {
        await this.eventPublisher.publishOrderEvent(input.tenantId, {
          type: 'order.status-changed',
          order: updated,
          previousStatus,
          destination: input.destination,
          occurredAt: new Date().toISOString(),
        } as any);
      }

      return updated;
    },
  };

  confirmOrder: ConfirmOrderUseCase = {
    execute: async (input) => {
      if (input.notes !== undefined && input.notes !== null) {
        if (typeof input.notes !== 'string' || input.notes.length > 280) {
          throw new ValidationError('Las notas generales no pueden superar 280 caracteres');
        }
      }

      // 1. Validar sesión activa, pertenencia tenant/table y pago previo
      const session = await assertSessionActive(input.tenantId, input.sessionId, {
        tableId: input.tableId,
        paymentRepo: this.paymentRepo,
        sessionService: this.sessionService as OrderingSessionPort,
        strictTransport: true,
      });

      const effectiveTableId = deriveEffectiveTableId(session?.tableId, input.tableId);

      const isStaff = ['ADMIN', 'MANAGER', 'STAFF', 'WAITER'].includes(
        (input.userRole || '').trim().toUpperCase()
      );
      if (this.identitySettings && !isStaff) {
        const mode = await this.identitySettings.getOperatingMode(input.tenantId);
        if (mode === 'waiter_only') {
          throw new SessionNotOrderableError('El autoservicio por QR está inactivo en modo solo meseros');
        }
      }

      // 2. Comprobar y recuperar reserva huérfana si existe y no está en vuelo
      const reservationRepo = this.cartRepo as any;
      const hasReservationPort =
        'reserveCart' in this.cartRepo && typeof reservationRepo.reserveCart === 'function';

      if (hasReservationPort) {
        const pending = await reservationRepo.findReservation(input.tenantId, input.sessionId);
        if (pending) {
          const isLeaseActive =
            typeof reservationRepo.isReservationLeaseActive === 'function'
              ? await reservationRepo.isReservationLeaseActive(
                  input.tenantId,
                  input.sessionId,
                  pending.operationId
                )
              : isOperationInFlight(pending.operationId);

          if (isLeaseActive) {
            throw new CartBusyError();
          }

          // Recuperación determinista con Fencing Transaccional en Postgres
          // NOTA X3: DENTRO de runInSessionLock se ejecuta ÚNICAMENTE Postgres (findById + abortReservationFence)
          // Las llamadas de Redis (ackReservation / restoreReservation) se hacen FUERA del lock.
          const recoverWork = async (
            tx?: any
          ): Promise<{
            action: 'ACK' | 'RESTORE';
            existingOrder?: OrderDTO | null;
          }> => {
            const currentPending = await reservationRepo.findReservation(input.tenantId, input.sessionId);
            if (!currentPending || currentPending.operationId !== pending.operationId) {
              return { action: 'RESTORE' };
            }
            if (typeof reservationRepo.isReservationLeaseActive === 'function') {
              const stillActive = await reservationRepo.isReservationLeaseActive(
                input.tenantId,
                input.sessionId,
                currentPending.operationId
              );
              if (stillActive) {
                throw new CartBusyError();
              }
            }

            const fenceRepo = this.orderRepo as any;
            let fenceStatus: 'COMMITTED' | 'ABORTED' = 'ABORTED';
            if (typeof fenceRepo.abortReservationFence === 'function') {
              fenceStatus = await fenceRepo.abortReservationFence(
                input.tenantId,
                input.sessionId,
                currentPending.operationId,
                currentPending.orderId,
                tx
              );
            }

            if (fenceStatus === 'COMMITTED') {
              const existing = await (this.orderRepo as any).findById(
                input.tenantId,
                currentPending.orderId,
                tx
              );
              return { action: 'ACK', existingOrder: existing };
            }

            return { action: 'RESTORE' };
          };

          const recoveryDecision = this.txCoordinator
            ? await this.txCoordinator.runInSessionLock(
                input.tenantId,
                input.sessionId,
                recoverWork
              )
            : await recoverWork();

          if (recoveryDecision?.action === 'ACK') {
            await reservationRepo.ackReservation(
              input.tenantId,
              input.sessionId,
              pending.operationId
            );
            if (recoveryDecision.existingOrder) {
              const liveCart = await this.cartRepo.get(
                input.tenantId,
                input.sessionId,
                config.cartTtlSeconds
              );
              if (!liveCart.items || liveCart.items.length === 0) {
                return recoveryDecision.existingOrder;
              }
            }
          } else if (recoveryDecision?.action === 'RESTORE') {
            const restored = await reservationRepo.restoreReservation(
              input.tenantId,
              input.sessionId,
              pending.operationId,
              config.cartTtlSeconds,
              { requireExpiredLease: true }
            );
            if (restored && (restored.status === 'CONFLICT' || restored.status === 'ACTIVE')) {
              throw new CartBusyError();
            }
          }
        }
      }

      // 3. Generar operationId y orderId para el nuevo snapshot
      const operationId = randomUUID();
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      markOperationInFlight(operationId);
      let heartbeatTimer: NodeJS.Timeout | null = null;
      let leaseLost = false;
      let cartReserved = false;
      let orderSaved = false;

      try {
        let reservedItems: CartItemDTO[];

        if (hasReservationPort) {
          const reserveResult = await reservationRepo.reserveCart(
            input.tenantId,
            input.sessionId,
            operationId,
            orderId,
            config.cartTtlSeconds
          );

          if (reserveResult.status === 'EXISTING_RESERVATION') {
            throw new CartBusyError();
          }
          if (reserveResult.status === 'EMPTY') {
            throw new CartEmptyError();
          }
          cartReserved = true;
          reservedItems = reserveResult.reservation.items;

          if (typeof reservationRepo.refreshReservationLease === 'function') {
            const leaseTtlMs =
              typeof reservationRepo.leaseTtlMs === 'number' ? reservationRepo.leaseTtlMs : 30000;
            const heartbeatIntervalMs = Math.max(50, Math.floor(leaseTtlMs / 3));
            heartbeatTimer = setInterval(() => {
              reservationRepo
                .refreshReservationLease(input.tenantId, input.sessionId, operationId)
                .then((ok: boolean) => {
                  if (!ok) {
                    leaseLost = true;
                  }
                })
                .catch(() => {
                  leaseLost = true;
                });
            }, heartbeatIntervalMs);
            if (heartbeatTimer.unref) {
              heartbeatTimer.unref();
            }
          }
        } else {
          const cart = await this.cartRepo.get(
            input.tenantId,
            input.sessionId,
            config.cartTtlSeconds
          );
          if (!cart.items || cart.items.length === 0) {
            throw new CartEmptyError();
          }
          reservedItems = cart.items;
        }

        // Operaciones de catálogo y validación de precios FUERA del advisory lock
        const productIds = Array.from(new Set(reservedItems.map((i) => i.productId)));
        const validatedProducts = await this.catalogValidation.getOrderableProducts(
          input.tenantId,
          productIds
        );

        const priced = validateAndPriceCart(reservedItems, validatedProducts);

        let effectiveEstimatedMinutes = 18;
        if (this.identitySettings) {
          try {
            const tenantMinutes = await this.identitySettings.getEstimatedPrepMinutes(input.tenantId);
            if (typeof tenantMinutes === 'number' && !isNaN(tenantMinutes)) {
              effectiveEstimatedMinutes = Math.min(120, Math.max(5, tenantMinutes));
            }
          } catch {
            effectiveEstimatedMinutes = 18;
          }
        }

        if (isStaff && input.estimatedMinutes !== undefined && input.estimatedMinutes !== null) {
          effectiveEstimatedMinutes = Math.min(120, Math.max(5, input.estimatedMinutes));
        }

        if (leaseLost) {
          throw new CartBusyError(input.sessionId);
        }

        const hasKitchen = priced.items.some((i) => (i.destination || 'kitchen') === 'kitchen');
        const hasBar = priced.items.some((i) => i.destination === 'bar');

        const order: OrderDTO = {
          id: orderId,
          tenantId: input.tenantId,
          sessionId: input.sessionId,
          tableId: effectiveTableId,
          status: 'PLACED',
          kitchenStatus: hasKitchen ? 'PLACED' : undefined,
          barStatus: hasBar ? 'PLACED' : undefined,
          destinationStatus: {
            ...(hasKitchen ? { kitchen: 'PLACED' } : {}),
            ...(hasBar ? { bar: 'PLACED' } : {}),
          },
          total: priced.total,
          items: priced.items,
          notes: input.notes && input.notes.trim() !== '' ? input.notes.trim() : undefined,
          estimatedMinutes: effectiveEstimatedMinutes,
          delayMinutes: 0,
          overdue: false,
          createdAt: new Date().toISOString(),
        };

        // Persistencia atómica protegida por pg_advisory_xact_lock (SOLO Postgres dentro del lock)
        const persistOrderWork = async (tx?: any): Promise<OrderDTO> => {
          if (this.paymentRepo) {
            const payment = await (this.paymentRepo as any).findBySession(
              input.tenantId,
              input.sessionId,
              tx
            );
            if (payment) {
              throw new SessionNotActiveError('La sesión ya ha sido pagada');
            }
          }

          // Fencing transaccional en Postgres dentro del lock (cero I/O externo)
          if (hasReservationPort) {
            const fenceRepo = this.orderRepo as any;
            if (typeof fenceRepo.claimReservationFence === 'function') {
              const fenceStatus = await fenceRepo.claimReservationFence(
                input.tenantId,
                input.sessionId,
                operationId,
                orderId,
                tx
              );
              if (fenceStatus !== 'COMMITTED') {
                leaseLost = true;
                throw new CartBusyError(input.sessionId);
              }
            }
          }

          return (this.orderRepo as any).save(input.tenantId, order, tx);
        };

        const savedOrder = this.txCoordinator
          ? await this.txCoordinator.runInSessionLock(
              input.tenantId,
              input.sessionId,
              persistOrderWork
            )
          : await persistOrderWork();

        orderSaved = true;

        // Limpiar reserva y emitir eventos solo TRAS el commit exitoso
        if (hasReservationPort) {
          await reservationRepo.ackReservation(input.tenantId, input.sessionId, operationId);
        } else {
          await this.cartRepo.clear(input.tenantId, input.sessionId);
        }

        if (this.eventPublisher) {
          await this.eventPublisher.publishOrderEvent(input.tenantId, {
            type: 'order.created',
            order: savedOrder,
            occurredAt: new Date().toISOString(),
          });
        }

        return savedOrder;
      } catch (err) {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (cartReserved && !orderSaved && hasReservationPort && !leaseLost) {
          try {
            if (typeof reservationRepo.releaseReservationLease === 'function') {
              await reservationRepo.releaseReservationLease(
                input.tenantId,
                input.sessionId,
                operationId
              );
            }
            await reservationRepo.restoreReservation(
              input.tenantId,
              input.sessionId,
              operationId,
              config.cartTtlSeconds
            );
          } catch {
            // Silently ignore secondary restore failure
          }
        }
        throw err;
      } finally {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (
          cartReserved &&
          !leaseLost &&
          hasReservationPort &&
          typeof reservationRepo.releaseReservationLease === 'function'
        ) {
          await reservationRepo
            .releaseReservationLease(input.tenantId, input.sessionId, operationId)
            .catch(() => {});
        }
        markOperationFinished(operationId);
      }
    },
  };

  getOrder: GetOrderUseCase = {
    execute: async (input) => {
      const order = await this.orderRepo.findById(input.tenantId, input.orderId);
      if (!order) {
        throw new OrderNotFoundError();
      }

      const normalizedRole = (input.requester.role || '').trim().toLowerCase();
      if (
        (normalizedRole === 'guest' || normalizedRole === 'customer' || normalizedRole === '') &&
        order.sessionId !== input.requester.sessionId
      ) {
        throw new ForbiddenError('No puedes ver órdenes de otra mesa');
      }

      return order;
    },
  };

  getOrderHistory: GetOrderHistoryUseCase = {
    execute: async (input) => {
      const order = await this.orderRepo.findById(input.tenantId, input.orderId);
      if (!order) {
        throw new OrderNotFoundError();
      }

      const role = input.requester.role?.toLowerCase();
      const isStaff = role && ['staff', 'manager', 'admin', 'monitor', 'waiter', 'cashier'].includes(role);
      if (!isStaff && order.sessionId !== input.requester.sessionId) {
        throw new ForbiddenError('No puedes ver el historial de órdenes de otra mesa');
      }

      if (!this.orderRepo.getOrderHistory) {
        return [];
      }

      return this.orderRepo.getOrderHistory(input.tenantId, input.orderId);
    },
  };

  updateOrderDelay: UpdateOrderDelayUseCase = {
    execute: async (input) => {
      if (
        input.delayMinutes === undefined ||
        typeof input.delayMinutes !== 'number' ||
        !Number.isInteger(input.delayMinutes) ||
        input.delayMinutes < 1 ||
        input.delayMinutes > 120
      ) {
        throw new ValidationError('delayMinutes debe ser un número entero entre 1 y 120');
      }

      const order = await this.orderRepo.findById(input.tenantId, input.orderId);
      if (!order) {
        throw new OrderNotFoundError();
      }

      if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
        throw new OrderAlreadyTerminalError('No se puede asignar demora a una orden en estado terminal');
      }

      if (!this.orderRepo.updateDelay) {
        throw new Error('updateDelay no implementado');
      }

      const updated = await this.orderRepo.updateDelay(
        input.tenantId,
        input.orderId,
        input.delayMinutes
      );

      if (this.eventPublisher) {
        await this.eventPublisher.publishOrderEvent(input.tenantId, {
          type: 'order.delay-updated',
          order: updated,
          delayMinutes: input.delayMinutes,
          occurredAt: new Date().toISOString(),
        } as any);
      }

      return updated;
    },
  };

  listSessionOrders: ListSessionOrdersUseCase = {
    execute: async (input) => {
      return this.orderRepo.listBySession(input.tenantId, input.sessionId);
    },
  };

  listTenantOrders: ListTenantOrdersUseCase = {
    execute: async (input) => {
      return this.orderRepo.listByTenant(input.tenantId, input.filter);
    },
  };

  cancelOrder: CancelOrderUseCase = {
    execute: async (input) => {
      const { cancelled, previousStatus } = await this.withStatusConflictRetry(async () => {
        const order = await this.orderRepo.findById(input.tenantId, input.orderId);
        if (!order) {
          throw new OrderNotFoundError();
        }

        if (!canTransition(order.status, 'CANCELLED')) {
          throw new InvalidStatusTransitionError();
        }

        const expectedState: ExpectedOrderState = {
          status: order.status,
          kitchenStatus: order.kitchenStatus ?? null,
          barStatus: order.barStatus ?? null,
        };

        const persisted = await this.orderRepo.cancel(
          input.tenantId,
          input.orderId,
          new Date(),
          expectedState
        );

        return { cancelled: persisted, previousStatus: order.status };
      });

      if (this.eventPublisher) {
        await this.eventPublisher.publishOrderEvent(input.tenantId, {
          type: 'order.status-changed',
          order: cancelled,
          previousStatus,
          occurredAt: new Date().toISOString(),
        });
      }

      return cancelled;
    },
  };
}
