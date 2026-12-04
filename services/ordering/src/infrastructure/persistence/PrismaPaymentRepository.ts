import { PrismaClient } from '@prisma/client';
import { PaymentDTO, PaymentMethod, PaymentRepository } from '@packages/shared-types';

export class PrismaPaymentRepository implements PaymentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private mapToDTO(record: any): PaymentDTO {
    return {
      id: record.id,
      tenantId: record.tenantId,
      sessionId: record.sessionId,
      tableId: record.tableId,
      amount: Number(record.amount),
      method: record.method as PaymentMethod,
      ordersCount: record.ordersCount,
      recordedBy: record.recordedBy,
      createdAt:
        record.createdAt instanceof Date ? record.createdAt.toISOString() : record.createdAt,
      invoiceStatus: (record.invoiceStatus as any) || 'none',
      invoiceRef: record.invoiceRef ?? undefined,
      invoiceError: record.invoiceError ?? undefined,
    };
  }

  async save(tenantId: string, payment: PaymentDTO, tx?: any): Promise<PaymentDTO> {
    const client = tx || this.prisma;
    try {
      const created = await client.payment.create({
        data: {
          id: payment.id,
          tenantId,
          sessionId: payment.sessionId,
          tableId: payment.tableId,
          amount: payment.amount,
          method: payment.method as any,
          ordersCount: payment.ordersCount,
          recordedBy: payment.recordedBy,
          createdAt: payment.createdAt ? new Date(payment.createdAt) : undefined,
          invoiceStatus: payment.invoiceStatus || 'none',
          invoiceRef: payment.invoiceRef ?? null,
          invoiceError: payment.invoiceError ?? null,
        },
      });
      return this.mapToDTO(created);
    } catch (err: any) {
      if (err?.code === 'P2002' || err?.message?.includes('Unique constraint')) {
        const existing = await this.findBySession(tenantId, payment.sessionId, tx);
        if (existing) {
          return existing;
        }
      }
      throw err;
    }
  }

  async findBySession(tenantId: string, sessionId: string, tx?: any): Promise<PaymentDTO | null> {
    const client = tx || this.prisma;
    const found = await client.payment.findUnique({
      where: {
        tenantId_sessionId: {
          tenantId,
          sessionId,
        },
      },
    });

    if (!found) {
      return null;
    }
    return this.mapToDTO(found);
  }

  async updateInvoiceStatus(
    tenantId: string,
    paymentId: string,
    data: { invoiceStatus: string; invoiceRef?: string; invoiceError?: string },
    tx?: any
  ): Promise<PaymentDTO> {
    const client = tx || this.prisma;
    const existing = await client.payment.findFirst({
      where: { id: paymentId, tenantId },
    });
    if (!existing) {
      throw new Error(`Payment ${paymentId} not found for tenant ${tenantId}`);
    }
    const updated = await client.payment.update({
      where: { id: paymentId },
      data: {
        invoiceStatus: data.invoiceStatus,
        invoiceRef: data.invoiceRef ?? null,
        invoiceError: data.invoiceError ?? null,
      },
    });
    return this.mapToDTO(updated);
  }
}
