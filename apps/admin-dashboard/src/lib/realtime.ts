import { io, Socket } from 'socket.io-client';
import { getValidAccessToken } from './api';

export function connectOrdersSocket(
  token: string,
  baseUrl = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:4000'
): Socket {
  const url = baseUrl.endsWith('/') ? `${baseUrl}orders` : `${baseUrl}/orders`;

  let manuallyDisconnected = false;
  let forceTokenRefresh = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const socket = io(url, {
    auth: (cb) => {
      const shouldForceRefresh = forceTokenRefresh;
      forceTokenRefresh = false;
      return (async () => {
        try {
          const validToken = await getValidAccessToken(shouldForceRefresh);
          cb({ token: validToken || token });
        } catch {
          cb({ token });
        }
      })();
    },
    autoConnect: true,
  });

  const scheduleReconnect = (delayMs: number) => {
    if (manuallyDisconnected) return;
    clearReconnectTimer();
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!manuallyDisconnected) {
        socket.connect();
      }
    }, delayMs);
  };

  socket.on('connect', () => {
    clearReconnectTimer();
    forceTokenRefresh = false;
  });

  socket.on('disconnect', (reason) => {
    if (manuallyDisconnected) return;
    if (reason === 'io server disconnect') {
      const delayMs = Math.floor(Math.random() * 1000);
      scheduleReconnect(delayMs);
    }
  });

  socket.on('connect_error', (err) => {
    if (typeof err?.message === 'string' && err.message.includes('UNAUTHORIZED')) {
      forceTokenRefresh = true;
    }
    if (manuallyDisconnected) return;
    if (socket.active === false) {
      const delayMs = 2000 + Math.floor(Math.random() * 3000);
      scheduleReconnect(delayMs);
    }
  });

  const originalDisconnect = socket.disconnect;
  socket.disconnect = function (this: Socket) {
    manuallyDisconnected = true;
    clearReconnectTimer();
    return originalDisconnect.apply(this ?? socket);
  } as Socket['disconnect'];

  return socket;
}
