import {
  CartRepository,
  ConfirmCheckoutUseCase,
  EventPublisher,
  GetBillUseCase,
  OrderRepository,
  PaymentRepository,
  ServiceCallRepository,
  SessionServicePort,
  InvoiceProvider,
  PaymentDTO,
} from '@packages/shared-types';
import { GetBill } from './GetBill';
import { ConfirmCheckout, ConfirmCheckoutOptions } from './ConfirmCheckout';
import { TransactionCoordinator } from './ports/TransactionCoordinator';
import { OrderingSessionPort } from '../domain/sessionValidation';

export class CheckoutUseCases {
  public readonly getBill: GetBillUseCase;
  public readonly confirmCheckout: ConfirmCheckoutUseCase;
  public readonly retryInvoice?: {
    execute: (input: { tenantId: string; sessionId: string; customer?: any }) => Promise<PaymentDTO>;
  };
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

    this.getBill = new GetBill(this.orderRepo, this.paymentRepo);
    this.confirmCheckout = new ConfirmCheckout(
      this.orderRepo,
      this.paymentRepo,
      this.sessionService,
      this.cartRepo,
      this.serviceCallRepo,
      this.eventPublisher,
      {
        txCoordinator: this.txCoordinator,
        invoiceProvider: this.invoiceProvider,
      }
    );

    if (this.invoiceProvider) {
      this.retryInvoice = {
        execute: async (input: { tenantId: string; sessionId: string; customer?: any }) => {
          const payment = await this.paymentRepo.findBySession(input.tenantId, input.sessionId);
          if (!payment) {
            throw new Error(`No existe pago registrado para la sesión ${input.sessionId}`);
          }

          const orders = await this.orderRepo.listBySession(input.tenantId, input.sessionId);
          const itemsPayload = orders.flatMap((o) =>
            o.items.map((i) => ({
              name: i.productName,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              total: i.unitPrice * i.quantity,
            }))
          );

          let invoiceStatus: PaymentDTO['invoiceStatus'] = payment.invoiceStatus;
          let invoiceRef = payment.invoiceRef;
          let invoiceError = payment.invoiceError;

          try {
            const invoiceRes = await this.invoiceProvider!.issue({
              tenantId: input.tenantId,
              paymentId: payment.id,
              amount: payment.amount,
              customer: input.customer,
              items: itemsPayload,
            });

            invoiceStatus = invoiceRes.status;
            invoiceRef = invoiceRes.ref;
            invoiceError = invoiceRes.error;
          } catch (err: any) {
            invoiceStatus = 'error';
            invoiceError = err?.message || 'Error en reintento de emisión';
          }

          if (typeof (this.paymentRepo as any).updateInvoiceStatus === 'function') {
            return (this.paymentRepo as any).updateInvoiceStatus(input.tenantId, payment.id, {
              invoiceStatus,
              invoiceRef,
              invoiceError,
            });
          }

          payment.invoiceStatus = invoiceStatus;
          payment.invoiceRef = invoiceRef;
          payment.invoiceError = invoiceError;
          return payment;
        },
      };
    }
  }
}
