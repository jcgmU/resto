import { Server as HttpServer } from 'http';
import { Server as SocketIoServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { RealtimeEmitter } from '@packages/shared-types';
import { validateJwtSecret } from '../../config/requireJwtSecret';

interface DecodedToken {
  sub?: string;
  tenantId?: string;
  role?: string;
  sessionId?: string;
  exp?: number;
}

const MAX_TIMEOUT_MS = 2147483647;

export class SocketIoRealtimeEmitter implements RealtimeEmitter {
  public io: SocketIoServer;
  private ordersNamespace: ReturnType<SocketIoServer['of']>;

  constructor(server: HttpServer, jwtSecret: string) {
    const verifiedSecret = validateJwtSecret(jwtSecret);
    this.io = new SocketIoServer(server, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST', 'PATCH'],
      },
    });

    this.ordersNamespace = this.io.of('/orders');

    this.ordersNamespace.use((socket: Socket, next) => {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication error: token missing'));
      }

      try {
        const decoded = jwt.verify(token, verifiedSecret) as DecodedToken;
        socket.data.user = decoded;

        const role = (decoded.role || '').toLowerCase();
        const tenantId = decoded.tenantId;
        const sessionId = decoded.sessionId;

        const isStaff = ['staff', 'manager', 'admin', 'waiter', 'monitor', 'cashier'].includes(role);

        if (isStaff) {
          if (tenantId) {
            socket.join(`tenant:${tenantId}`);
          }
        } else if (role === 'guest') {
          if (sessionId) {
            socket.join(`session:${sessionId}`);
          }
        }

        next();
      } catch (err) {
        next(new Error('Authentication error: invalid token'));
      }
    });

    this.ordersNamespace.on('connection', (socket: Socket) => {
      const user = socket.data?.user as DecodedToken | undefined;
      if (typeof user?.exp !== 'number' || !Number.isFinite(user.exp)) {
        return;
      }

      const expMs = user.exp * 1000;
      let expiryTimer: ReturnType<typeof setTimeout> | null = null;

      const clearExpiryTimer = () => {
        if (expiryTimer !== null) {
          clearTimeout(expiryTimer);
          expiryTimer = null;
        }
      };

      const scheduleDisconnect = () => {
        const remainingMs = Math.max(0, expMs - Date.now());
        if (remainingMs === 0) {
          socket.disconnect(true);
          return;
        }

        const stepMs = Math.min(remainingMs, MAX_TIMEOUT_MS);
        expiryTimer = setTimeout(() => {
          expiryTimer = null;
          if (Date.now() >= expMs) {
            socket.disconnect(true);
          } else if (socket.connected) {
            scheduleDisconnect();
          }
        }, stepMs);
        expiryTimer.unref?.();
      };

      socket.once('disconnect', clearExpiryTimer);
      scheduleDisconnect();
    });
  }

  emitToTenant(tenantId: string, event: string, payload: unknown): void {
    this.ordersNamespace.to(`tenant:${tenantId}`).emit(event, payload);
  }

  emitToSession(sessionId: string, event: string, payload: unknown): void {
    this.ordersNamespace.to(`session:${sessionId}`).emit(event, payload);
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.io.close(() => resolve());
    });
  }
}
