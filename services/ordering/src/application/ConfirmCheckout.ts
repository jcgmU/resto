import { randomUUID } from 'crypto';
import {
  BillDTO,
  CartRepository,
  ConfirmCheckoutUseCase,
  EventPublisher,
  InvoiceStatus,
  OrderDTO,
  OrderRepository,
  PaymentDTO,
  PaymentMethod,
  PaymentRepository,
  PendingOrderSummaryDTO,
  ServiceCallRepository,
  SessionServicePort,
  InvoiceProvider,
} from '@packages/shared-types';
import { calculateBill } from '../domain/bill';
import { validatePaymentMethod } from '../domain/payment';
import {
  BillEmptyError,
  CartBusyError,
  ForbiddenError,
  OrdersNotDeliveredError,
  SessionCloseFailedError,
} from '../domain/errors';
import { guardCheckoutSession } from './sessionGuard';
import { OrderingSessionPort } from '../domain/sessionValidation';
import { TransactionCoordinator } from './ports/TransactionCoordinator';
import { isOperationInFlight } from './ports/CartReservationPort';
import { config } from '../config';

export interface ConfirmCheckoutResult {
  bill: BillDTO;
  payment: PaymentDTO;
  isExisting?: boolean;
}

export interface ConfirmCheckoutOptions {
  txCoordinator?: TransactionCoordinator;
  invoiceProvider?: InvoiceProvider;
}

export class ConfirmCheckout implements ConfirmCheckoutUseCase {
  private localCompletedCheckouts = new Set<string>();
  private readonly txCoordinator?: TransactionCoordinator;
  private readonly invoiceProvider?: InvoiceProvider;

  constructor(
    private readonly orderRepo: OrderRepository,
    private readonly paymentRepo: PaymentRepository,
    private readonly sessionService: SessionServicePort | OrderingSessionPort,
    private readonly cartRepo: CartRepository,
    private readonly serviceCallRepo: ServiceCallRepository,
    private readonly eventPublisher?: EventPublisher,
    txCoordinatorOrOptions?: TransactionCoordinator | ConfirmCheckoutOptions,
    invoiceProvider?: InvoiceProvider
  ) {
    if (
      txCoordinatorOrOptions &&
      typeof (txCoordinatorOrOptions as TransactionCoordinator).runInSessionLock === 'function'
    ) {
      this.txCoordinator = txCoordinatorOrOptions as TransactionCoordinator;
      this.invoiceProvider = invoiceProvider;
    } else if (txCoordinatorOrOptions && typeof txCoordinatorOrOptions === 'object') {
      const opts = txCoordinatorOrOptions as ConfirmCheckoutOptions;
      this.txCoordinator = opts.txCoordinator;
      this.invoiceProvider = opts.invoiceProvider ?? invoiceProvider;
    } else {
      this.invoiceProvider = invoiceProvider;
    }
  }

  async execute(input: {
    tenantId: string;
    sessionId: string;
    tableId?: string;
    method: PaymentMethod;
    recordedBy: string;
    role?: string;
    closePendingOrders?: boolean;
    invoiceMode?: 'simple' | 'dian';
    invoiceCustomer?: {
      type?: 'final_consumer' | 'business';
      taxId?: string;
      legalName?: string;
      email?: string;
    };
  }): Promise<ConfirmCheckoutResult> {
    const { tenantId, sessionId, tableId, recordedBy } = input;
    const method = validatePaymentMethod(input.method);
    const normalizedRole = (input.role || '').trim().toLowerCase();

    // 1. Idempotencia y Retry: Verificar primero si ya existe Payment para (tenantId, sessionId)
    // En retry ante fallo de closeSession, una sesión ya cerrada es normal: leer el pago antes de exigir sesión activa.
    const existingPayment = await this.paymentRepo.findBySession(tenantId, sessionId);

    // Validar sesión (active | billRequested; o closed si ya existe pago) y derivar mesa efectiva
    const { effectiveTableId } = await guardCheckoutSession({
      sessionService: this.sessionService,
      tenantId,
      sessionId,
      inputTableId: tableId,
      hasExistingPayment: Boolean(existingPayment),
    });

    let payment: PaymentDTO;
    let isExisting = false;
    let pendingOrders: OrderDTO[] = [];
    let cancelledOrders: OrderDTO[] = [];
    let calculatedOrdersForInvoice: OrderDTO[] = [];
    let cancelTime = new Date();

    if (existingPayment) {
      payment = existingPayment;
      isExisting = true;
    } else {
      // 2b. Recuperar reservas huérfanas de carrito antes de avanzar con el cobro
      if (
        'findReservation' in this.cartRepo &&
        typeof (this.cartRepo as any).findReservation === 'function'
      ) {
        const reservationRepo = this.cartRepo as any;
        const pending = await reservationRepo.findReservation(tenantId, sessionId);
        if (pending) {
          const isLeaseActive =
            typeof reservationRepo.isReservationLeaseActive === 'function'
              ? await reservationRepo.isReservationLeaseActive(tenantId, sessionId, pending.operationId)
              : isOperationInFlight(pending.operationId);

          if (!isLeaseActive) {
            const recoverWork = async (
              tx?: any
            ): Promise<{ action: 'ACK' | 'RESTORE' | 'NONE'; operationId?: string }> => {
              const currentPending = await reservationRepo.findReservation(tenantId, sessionId);
              if (!currentPending || currentPending.operationId !== pending.operationId) {
                return { action: 'NONE' };
              }
              if (typeof reservationRepo.isReservationLeaseActive === 'function') {
                const stillActive = await reservationRepo.isReservationLeaseActive(
                  tenantId,
                  sessionId,
                  currentPending.operationId
                );
                if (stillActive) return { action: 'NONE' };
              }

              const fenceRepo = this.orderRepo as any;
              let fenceStatus: 'COMMITTED' | 'ABORTED' = 'ABORTED';
              if (fenceRepo && typeof fenceRepo.abortReservationFence === 'function') {
                fenceStatus = await fenceRepo.abortReservationFence(
                  tenantId,
                  sessionId,
                  currentPending.operationId,
                  currentPending.orderId,
                  tx
                );
              } else if (this.orderRepo) {
                const existingOrder = await (this.orderRepo as any).findById(
                  tenantId,
                  currentPending.orderId,
                  tx
                );
                if (existingOrder) {
                  fenceStatus = 'COMMITTED';
                }
              }

              if (fenceStatus === 'COMMITTED') {
                return { action: 'ACK', operationId: currentPending.operationId };
              }

              return { action: 'RESTORE', operationId: currentPending.operationId };
            };

            const decision = this.txCoordinator
              ? await this.txCoordinator.runInSessionLock(tenantId, sessionId, recoverWork)
              : await recoverWork();

            if (decision?.action === 'ACK' && decision.operationId) {
              await reservationRepo.ackReservation(tenantId, sessionId, decision.operationId);
            } else if (decision?.action === 'RESTORE' && decision.operationId) {
              const restored = await reservationRepo.restoreReservation(
                tenantId,
                sessionId,
                decision.operationId,
                config.cartTtlSeconds,
                { requireExpiredLease: true }
              );
              if (restored && (restored.status === 'CONFLICT' || restored.status === 'ACTIVE')) {
                throw new CartBusyError();
              }
            }
          }
        }
      }

      const shouldIssueDian = Boolean(
        this.invoiceProvider && (input.invoiceMode === 'dian' || input.invoiceCustomer)
      );

      // 3. Coordinación transaccional local con pg_advisory_xact_lock
      // D2 (comprobación de órdenes pendientes, 403 por rol, y cancelForCheckout) se ejecutan DENTRO del lock y con el mismo tx.
      const checkoutWork = async (
        tx?: any
      ): Promise<{
        payment: PaymentDTO;
        isExisting: boolean;
        pendingOrders: OrderDTO[];
        cancelledOrders: OrderDTO[];
        calculatedOrders: OrderDTO[];
        cancelTime: Date;
      }> => {
        // Doble verificación dentro de la transacción protegida por lock
        const inTxPayment = await (this.paymentRepo as any).findBySession(
          tenantId,
          sessionId,
          tx
        );
        if (inTxPayment) {
          return {
            payment: inTxPayment,
            isExisting: true,
            pendingOrders: [],
            cancelledOrders: [],
            calculatedOrders: [],
            cancelTime: new Date(),
          };
        }

        // Calcular la cuenta leyendo las órdenes dentro de la misma transacción
        const orders = await (this.orderRepo as any).listBySession(tenantId, sessionId, tx);
        const calculated = calculateBill(orders);

        if (calculated.orders.length === 0) {
          throw new BillEmptyError(
            'BILL_EMPTY: No hay órdenes activas para cobrar en esta sesión'
          );
        }

        // Validación D2 dentro del lock transaccional
        const pending = orders.filter((o: OrderDTO) =>
          ['PLACED', 'IN_KITCHEN', 'READY'].includes(o.status)
        );

        if (pending.length > 0) {
          if (!input.closePendingOrders) {
            const pendingSummaries: PendingOrderSummaryDTO[] = pending.map((o: OrderDTO) => ({
              orderId: o.id,
              tableId: o.tableId,
              status: o.status,
              kitchenStatus: (o.kitchenStatus as any) ?? null,
              barStatus: (o.barStatus as any) ?? null,
              createdAt: o.createdAt,
              itemsCount: (o.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0),
            }));
            throw new OrdersNotDeliveredError(pendingSummaries);
          }

          if (normalizedRole !== 'admin' && normalizedRole !== 'manager') {
            throw new ForbiddenError(
              'Solo personal con rol admin o manager puede cerrar pedidos pendientes al cobrar'
            );
          }
        }

        const now = new Date();
        let closedForCheckout: OrderDTO[] = [];
        if (pending.length > 0) {
          const pendingIds = pending.map((o: OrderDTO) => o.id);
          closedForCheckout = await (this.orderRepo as any).cancelForCheckout(
            tenantId,
            pendingIds,
            now,
            tx
          );
        }

        const paymentToSave: PaymentDTO = {
          id: randomUUID(),
          tenantId,
          sessionId,
          tableId: effectiveTableId,
          amount: calculated.total, // CRITICAL: Server-calculated amount ONLY
          method,
          ordersCount: calculated.ordersCount,
          recordedBy,
          createdAt: new Date().toISOString(),
          invoiceStatus: shouldIssueDian ? 'pending' : 'none',
        };

        const saved = await (this.paymentRepo as any).save(tenantId, paymentToSave, tx);
        return {
          payment: saved,
          isExisting: false,
          pendingOrders: pending,
          cancelledOrders: closedForCheckout,
          calculatedOrders: calculated.orders,
          cancelTime: now,
        };
      };

      const result = this.txCoordinator
        ? await this.txCoordinator.runInSessionLock(tenantId, sessionId, checkoutWork)
        : await checkoutWork();

      payment = result.payment;
      isExisting = result.isExisting;
      pendingOrders = result.pendingOrders;
      cancelledOrders = result.cancelledOrders;
      calculatedOrdersForInvoice = result.calculatedOrders;
      cancelTime = result.cancelTime;

      // 3b. Emisión DIAN FUERA del lock después del commit
      if (!isExisting && shouldIssueDian && this.invoiceProvider) {
        let invoiceStatus: InvoiceStatus = 'none';
        let invoiceRef: string | undefined;
        let invoiceError: string | undefined;

        try {
          const itemsPayload = calculatedOrdersForInvoice.flatMap((o) =>
            (o.items || []).map((i) => ({
              name: i.productName,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              total: i.unitPrice * i.quantity,
            }))
          );

          const invoiceRes = await this.invoiceProvider.issue({
            tenantId,
            paymentId: payment.id,
            amount: payment.amount,
            customer: input.invoiceCustomer,
            items: itemsPayload,
          });

          invoiceStatus = invoiceRes.status;
          invoiceRef = invoiceRes.ref;
          invoiceError = invoiceRes.error;
        } catch (invoiceErr: any) {
          invoiceStatus = 'error';
          invoiceError = invoiceErr?.message || 'Error al emitir factura DIAN';
        }

        if (typeof (this.paymentRepo as any).updateInvoiceStatus === 'function') {
          payment = await (this.paymentRepo as any).updateInvoiceStatus(tenantId, payment.id, {
            invoiceStatus,
            invoiceRef,
            invoiceError,
          });
        } else {
          payment = {
            ...payment,
            invoiceStatus,
            invoiceRef,
            invoiceError,
          };
        }
      }

      // 3c. Publicar order.status-changed por cada orden cerrada en checkout (fuera del lock, tras commit)
      if (this.eventPublisher && !isExisting && pendingOrders.length > 0) {
        for (const p of pendingOrders) {
          const cancelled = cancelledOrders.find((c) => c.id === p.id) || {
            ...p,
            status: 'CANCELLED' as const,
            cancelReason: 'checkout',
            kitchenStatus: p.kitchenStatus ? ('CANCELLED' as const) : undefined,
            barStatus: p.barStatus ? ('CANCELLED' as const) : undefined,
            destinationStatus: {
              ...(p.kitchenStatus ? { kitchen: 'CANCELLED' as const } : {}),
              ...(p.barStatus ? { bar: 'CANCELLED' as const } : {}),
            },
            cancelledAt: cancelTime.toISOString(),
          };

          await this.eventPublisher.publishOrderEvent(tenantId, {
            type: 'order.status-changed',
            order: cancelled,
            previousStatus: p.status,
            occurredAt: cancelTime.toISOString(),
          });
        }
      }
    }

    // 4. Orquestación: closeSession DESPUÉS de persistir el pago en BD localmente
    // IMPORTANTE: NO mantener el transaction lock abierto durante la llamada HTTP externa.
    try {
      await this.sessionService.closeSession(tenantId, sessionId, {
        userId: recordedBy,
        role: 'staff',
      });
    } catch (err) {
      throw new SessionCloseFailedError(
        'SESSION_CLOSE_FAILED: Error al cerrar sesión en session service'
      );
    }

    // 5. Limpieza de residuos propios (solo claves de ordering, redis db1)
    const cleanupCart = async () => {
      if ('clearAll' in this.cartRepo && typeof (this.cartRepo as any).clearAll === 'function') {
        await (this.cartRepo as any).clearAll(tenantId, sessionId);
      } else {
        await this.cartRepo.clear(tenantId, sessionId);
      }
    };

    if (this.txCoordinator) {
      await this.txCoordinator.runInSessionLock(tenantId, sessionId, cleanupCart);
    } else {
      await cleanupCart();
    }

    try {
      const pendingCalls = await this.serviceCallRepo.listByTenant(tenantId, { status: 'pending' });
      const sessionCalls = pendingCalls.filter((c) => c.sessionId === sessionId);
      const resolveNow = new Date();
      for (const call of sessionCalls) {
        try {
          const resolved = await this.serviceCallRepo.resolve(tenantId, call.callId, resolveNow);
          if (this.eventPublisher) {
            await this.eventPublisher.publishServiceCallEvent(tenantId, {
              type: 'service-call.resolved',
              call: resolved,
              occurredAt: new Date().toISOString(),
            });
          }
        } catch (callErr) {
          console.warn(
            `[ConfirmCheckout] Failed to resolve/publish service call ${call.callId} for session ${sessionId}:`,
            callErr
          );
        }
      }
    } catch (err) {
      console.warn(
        `[ConfirmCheckout] Failed to list pending service calls for session ${sessionId}:`,
        err
      );
    }

    // 6. Publicar evento session.checkout-completed con outbox duradero y deduplicación determinista
    const eventId = `checkout-completed:${tenantId}:${sessionId}:${payment.id}`;
    const eventPayload = {
      eventId,
      type: 'session.checkout-completed' as const,
      tenantId,
      sessionId,
      tableId: effectiveTableId,
      payment,
      paymentId: payment.id,
      total: payment.amount,
      method: payment.method,
      paidAt: payment.createdAt || new Date().toISOString(),
      occurredAt: new Date().toISOString(),
    };

    let isAlreadyPublished = false;

    if (
      'isCheckoutEventPublished' in this.cartRepo &&
      typeof (this.cartRepo as any).isCheckoutEventPublished === 'function'
    ) {
      if (
        'ensureCheckoutOutboxPending' in this.cartRepo &&
        typeof (this.cartRepo as any).ensureCheckoutOutboxPending === 'function'
      ) {
        await (this.cartRepo as any).ensureCheckoutOutboxPending(tenantId, sessionId, eventPayload);
      }
      isAlreadyPublished = await (this.cartRepo as any).isCheckoutEventPublished(tenantId, sessionId);
    } else {
      const key = `${tenantId}:${sessionId}`;
      isAlreadyPublished = this.localCompletedCheckouts.has(key);
    }

    if (this.eventPublisher && !isAlreadyPublished) {
      await this.eventPublisher.publishCheckoutCompleted(tenantId, eventPayload as any);

      if (
        'markCheckoutCompleted' in this.cartRepo &&
        typeof (this.cartRepo as any).markCheckoutCompleted === 'function'
      ) {
        await (this.cartRepo as any).markCheckoutCompleted(tenantId, sessionId);
      } else {
        const key = `${tenantId}:${sessionId}`;
        this.localCompletedCheckouts.add(key);
      }
    }

    const currentOrders = await this.orderRepo.listBySession(tenantId, sessionId);
    const calculatedFinal = calculateBill(currentOrders);

    const bill: BillDTO = {
      sessionId,
      tableId: effectiveTableId,
      orders: calculatedFinal.orders,
      ordersCount: calculatedFinal.ordersCount,
      total: payment.amount,
      payment,
    };

    return { bill, payment, isExisting };
  }
}
