import { PaymentRepository } from '@packages/shared-types';
import {
  DomainError,
  SessionNotActiveError,
  SessionNotOrderableError,
  SessionUnreachableError,
  TableMismatchError,
  ValidationError,
} from './errors';

export interface SessionInfo {
  sessionId: string;
  tenantId: string;
  tableId?: string;
  status: 'active' | 'billRequested' | 'closed';
  createdAt?: string;
  expiresAt?: string;
}

export interface OrderingSessionPort {
  closeSession(
    tenantId: string,
    sessionId: string,
    requester: { userId: string; role: string }
  ): Promise<void>;
  getSession?(tenantId: string, sessionId: string): Promise<SessionInfo | null>;
}

export async function assertSessionActive(
  tenantId: string,
  sessionId: string,
  options?: {
    tableId?: string;
    sessionService?: OrderingSessionPort;
    paymentRepo?: PaymentRepository;
    tx?: any;
    strictTransport?: boolean;
  }
): Promise<SessionInfo | null> {
  let session: SessionInfo | null = null;

  // 1. Chequeo de pertenencia y estado con el microservicio de sesión
  if (options?.sessionService?.getSession) {
    let transportFailed = false;
    try {
      session = await options.sessionService.getSession(tenantId, sessionId);
    } catch (err: any) {
      if (err instanceof DomainError) throw err;
      if (options?.strictTransport) {
        throw new SessionUnreachableError(
          `Fallo al conectar con el microservicio de sesión: ${err.message}`
        );
      }
      transportFailed = true;
    }

    if (!transportFailed) {
      if (!session || session.status !== 'active') {
        throw new SessionNotOrderableError('La sesión no admite pedidos en su estado actual');
      }

      if (session.tenantId !== tenantId) {
        throw new ValidationError('El tenant de la sesión no coincide');
      }

      if (
        options?.tableId &&
        session.tableId &&
        session.tableId !== '*' &&
        session.tableId !== options.tableId
      ) {
        throw new TableMismatchError('La mesa indicada no coincide con la mesa de la sesión');
      }
    }
  }

  // 2. Chequeo de pago previo para la sesión (si ya se cobró mientras la sesión seguía active)
  if (options?.paymentRepo) {
    const payment = await (options.paymentRepo as any).findBySession(
      tenantId,
      sessionId,
      options.tx
    );
    if (payment) {
      throw new SessionNotActiveError('La sesión ya ha sido pagada');
    }
  }

  return session;
}
