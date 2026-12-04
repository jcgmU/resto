import http from 'http';
import { Server as SocketIOServer, Socket as ServerSocket } from 'socket.io';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { config } from '../config';

const DEFAULT_UPSTREAM_CONNECT_TIMEOUT_MS = 5000;

export interface SocketGatewayOptions {
  upstreamConnectTimeoutMs?: number;
}

interface BufferedEvent {
  event: string;
  args: unknown[];
}

interface UpstreamSession {
  upstream: ClientSocket;
  bufferedEvents: BufferedEvent[];
  isDeliveredToPanel: boolean;
  upstreamDisconnected: boolean;
  handoff: (onClientAny: (event: string, ...args: unknown[]) => void) => void;
  cleanup: () => void;
}

function resolveUpstreamConnectTimeoutMs(options?: SocketGatewayOptions): number {
  if (
    typeof options?.upstreamConnectTimeoutMs === 'number' &&
    Number.isFinite(options.upstreamConnectTimeoutMs) &&
    options.upstreamConnectTimeoutMs > 0
  ) {
    return options.upstreamConnectTimeoutMs;
  }
  const envTimeout = Number(process.env.ORDERING_WS_CONNECT_TIMEOUT_MS);
  if (Number.isFinite(envTimeout) && envTimeout > 0) {
    return envTimeout;
  }
  return DEFAULT_UPSTREAM_CONNECT_TIMEOUT_MS;
}

function getOrderingTargetUrl(): string {
  const orderingWsPort = process.env.ORDERING_WS_PORT;
  if (orderingWsPort) {
    return `http://localhost:${orderingWsPort}/orders`;
  }
  const orderingBase = process.env.ORDERING_SERVICE_URL || config.services.ordering;
  return `${orderingBase}/orders`;
}

export function attachSocketGateway(server: http.Server, options?: SocketGatewayOptions) {
  try {
    const corsModule = require('cors');
    if (typeof corsModule !== 'function' && typeof corsModule.default === 'function') {
      const corsFn = corsModule.default;
      (corsFn as { default?: unknown }).default = corsFn;
      if (require.cache[require.resolve('cors')]) {
        require.cache[require.resolve('cors')]!.exports = corsFn;
      }
    }
  } catch {}

  const io = new SocketIOServer(server, {
    cors: { origin: '*' },
    transports: ['websocket', 'polling'],
  });

  const ordersNs = io.of('/orders');
  const sessions = new WeakMap<ServerSocket, UpstreamSession>();

  ordersNs.use((clientSocket, next) => {
    const token = clientSocket.handshake.auth?.token;
    if (!token) {
      return next(new Error('UNAUTHORIZED'));
    }
    try {
      jwt.verify(token, config.jwtSecret);
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }

    if (clientSocket.conn.readyState !== 'open') {
      return next(new Error('CLIENT_DISCONNECTED'));
    }

    const connectTimeoutMs = resolveUpstreamConnectTimeoutMs(options);
    const upstream = ioc(getOrderingTargetUrl(), {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      timeout: connectTimeoutMs,
    });

    const bufferedEvents: BufferedEvent[] = [];
    let handshakeSettled = false;
    let handedOffToConnection = false;
    let cleanedUp = false;
    let clientAnyHandler: ((event: string, ...args: unknown[]) => void) | null = null;

    const session: UpstreamSession = {
      upstream,
      bufferedEvents,
      isDeliveredToPanel: false,
      upstreamDisconnected: false,
      handoff: () => {},
      cleanup: () => {},
    };

    const onUpstreamAny = (event: string, ...args: unknown[]) => {
      if (session.isDeliveredToPanel) {
        clientSocket.emit(event, ...args);
      } else {
        bufferedEvents.push({ event, args });
      }
    };

    let connectTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      onUpstreamFailure();
    }, connectTimeoutMs);

    const clearConnectTimer = () => {
      if (connectTimer !== null) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
    };

    const detachPreConnectClientListeners = () => {
      clientSocket.off('disconnect', onClientAbort);
      clientSocket.conn.off('close', onClientAbort);
    };

    const detachUpstreamListeners = () => {
      upstream.offAny(onUpstreamAny);
      upstream.off('connect', onUpstreamConnect);
      upstream.off('connect_error', onUpstreamFailure);
      upstream.off('disconnect', onUpstreamDisconnect);
      upstream.removeAllListeners();
    };

    const cleanup = () => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      clearConnectTimer();
      detachPreConnectClientListeners();
      if (clientAnyHandler) {
        clientSocket.offAny(clientAnyHandler);
        clientAnyHandler = null;
      }
      bufferedEvents.length = 0;
      detachUpstreamListeners();
      upstream.close();
      sessions.delete(clientSocket);
    };

    const onClientAbort = () => {
      if (handedOffToConnection || cleanedUp) {
        return;
      }
      const shouldRejectHandshake = !handshakeSettled;
      handshakeSettled = true;
      cleanup();
      if (shouldRejectHandshake) {
        next(new Error('CLIENT_DISCONNECTED'));
      }
    };

    function onUpstreamFailure() {
      if (handshakeSettled || cleanedUp) {
        return;
      }
      handshakeSettled = true;
      cleanup();
      next(new Error('UPSTREAM_UNAVAILABLE'));
    }

    const onUpstreamConnect = () => {
      if (handshakeSettled || cleanedUp) {
        return;
      }
      handshakeSettled = true;
      clearConnectTimer();
      sessions.set(clientSocket, session);
      next();
    };

    const onUpstreamDisconnect = () => {
      session.upstreamDisconnected = true;
      clearConnectTimer();
      // Keep bufferedEvents intact until the connection handler flushes them
      detachUpstreamListeners();
      upstream.close();

      if (handedOffToConnection) {
        cleanup();
        if (clientSocket.connected) {
          clientSocket.disconnect(true);
        }
      }
    };

    session.handoff = (onClientAny) => {
      handedOffToConnection = true;
      clientAnyHandler = onClientAny;
      detachPreConnectClientListeners();
    };
    session.cleanup = cleanup;

    upstream.onAny(onUpstreamAny);
    upstream.once('connect', onUpstreamConnect);
    upstream.once('connect_error', onUpstreamFailure);
    upstream.once('disconnect', onUpstreamDisconnect);

    clientSocket.once('disconnect', onClientAbort);
    clientSocket.conn.once('close', onClientAbort);
  });

  ordersNs.on('connection', (clientSocket) => {
    const session = sessions.get(clientSocket);
    if (!session) {
      clientSocket.disconnect(true);
      return;
    }

    const onClientAny = (event: string, ...args: unknown[]) => {
      if (session.upstream.connected) {
        session.upstream.emit(event, ...args);
      }
    };

    session.handoff(onClientAny);
    clientSocket.onAny(onClientAny);
    clientSocket.on('disconnect', () => {
      session.cleanup();
    });

    const pending = session.bufferedEvents.splice(0);
    session.isDeliveredToPanel = true;
    for (const { event, args } of pending) {
      clientSocket.emit(event, ...args);
    }

    if (session.upstreamDisconnected) {
      session.cleanup();
      if (clientSocket.connected) {
        clientSocket.disconnect(true);
      }
    }
  });

  return io;
}
