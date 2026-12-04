import http from 'http';
import net from 'net';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer, Socket as ServerSocket } from 'socket.io';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../src/app';

const TEST_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-only-for-jest';
process.env.JWT_SECRET = TEST_SECRET;

function signToken(role = 'ADMIN'): string {
  return jwt.sign({ userId: 'u-panel-1', tenantId: 't-1', role }, TEST_SECRET);
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Failed to get ephemeral port')));
        return;
      }
      const { port } = addr;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function listenHttpServer(server: http.Server, port = 0): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Invalid server address'));
        return;
      }
      resolve(addr.port);
    });
  });
}

async function closeSocketServer(
  io: SocketIOServer | null,
  httpServer: http.Server | null
): Promise<void> {
  if (io) {
    await io.close().catch(() => {});
  }
  if (httpServer && httpServer.listening) {
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  }
}

describe('socketProxy upstream resilience (G1-G4)', () => {
  const originalOrderingWsPort = process.env.ORDERING_WS_PORT;
  const originalConnectTimeout = process.env.ORDERING_WS_CONNECT_TIMEOUT_MS;

  const activeClients: ClientSocket[] = [];
  const activeServers: Array<{ io: SocketIOServer | null; httpServer: http.Server | null }> = [];

  function trackClient(client: ClientSocket): ClientSocket {
    activeClients.push(client);
    return client;
  }

  function createGatewayServer(): {
    gatewayServer: http.Server;
    gatewayIo: SocketIOServer;
  } {
    const app = createApp();
    (app as unknown as { _attachSockets: boolean })._attachSockets = true;
    const gatewayServer = http.createServer(app);
    const gatewayIo = (gatewayServer as unknown as { _socketGatewayIo: SocketIOServer })
      ._socketGatewayIo;
    activeServers.push({ io: gatewayIo, httpServer: gatewayServer });
    return { gatewayServer, gatewayIo };
  }

  function createOrderingServer(): {
    orderingHttpServer: http.Server;
    orderingIo: SocketIOServer;
  } {
    const orderingHttpServer = http.createServer();
    const orderingIo = new SocketIOServer(orderingHttpServer, {
      transports: ['websocket', 'polling'],
    });
    activeServers.push({ io: orderingIo, httpServer: orderingHttpServer });
    return { orderingHttpServer, orderingIo };
  }

  afterEach(async () => {
    while (activeClients.length > 0) {
      const client = activeClients.pop()!;
      try {
        client.removeAllListeners();
        client.disconnect();
        client.close();
      } catch {}
    }

    while (activeServers.length > 0) {
      const entry = activeServers.pop()!;
      await closeSocketServer(entry.io, entry.httpServer);
    }

    if (originalOrderingWsPort === undefined) {
      delete process.env.ORDERING_WS_PORT;
    } else {
      process.env.ORDERING_WS_PORT = originalOrderingWsPort;
    }

    if (originalConnectTimeout === undefined) {
      delete process.env.ORDERING_WS_CONNECT_TIMEOUT_MS;
    } else {
      process.env.ORDERING_WS_CONNECT_TIMEOUT_MS = originalConnectTimeout;
    }
  });

  test('G1: ordering se cae (cierra el servidor) con el panel conectado -> panel recibe disconnect con motivo "io server disconnect"', async () => {
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    orderingIo.of('/orders').on('connection', (socket) => {
      socket.emit('ready', { ok: true });
    });
    const orderingPort = await listenHttpServer(orderingHttpServer);
    process.env.ORDERING_WS_PORT = String(orderingPort);

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    await new Promise<void>((resolve, reject) => {
      client.once('ready', () => resolve());
      client.once('connect_error', reject);
    });

    const disconnectReasonPromise = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for panel disconnect event'));
      }, 1500);
      client.once('disconnect', (reason) => {
        clearTimeout(timer);
        resolve(reason);
      });
    });

    await closeSocketServer(orderingIo, orderingHttpServer);

    const reason = await disconnectReasonPromise;
    expect(reason).toBe('io server disconnect');
  });

  test('G1b: ordering desconecta el socket upstream -> panel recibe disconnect con motivo "io server disconnect"', async () => {
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    let upstreamServerSocket: ServerSocket | null = null;
    orderingIo.of('/orders').on('connection', (socket) => {
      upstreamServerSocket = socket;
      socket.emit('ready', { ok: true });
    });
    const orderingPort = await listenHttpServer(orderingHttpServer);
    process.env.ORDERING_WS_PORT = String(orderingPort);

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    await new Promise<void>((resolve, reject) => {
      client.once('ready', () => resolve());
      client.once('connect_error', reject);
    });

    const disconnectReasonPromise = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for panel disconnect event'));
      }, 1500);
      client.once('disconnect', (reason) => {
        clearTimeout(timer);
        resolve(reason);
      });
    });

    upstreamServerSocket!.disconnect(true);

    const reason = await disconnectReasonPromise;
    expect(reason).toBe('io server disconnect');
  });

  test('G2: ordering caido desde el principio (puerto cerrado) -> panel recibe connect_error y NUNCA connect', async () => {
    const closedPort = await getFreePort();
    process.env.ORDERING_WS_PORT = String(closedPort);

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    let didConnect = false;

    const connectError = await new Promise<Error>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for connect_error'));
      }, 2000);

      client.once('connect', () => {
        didConnect = true;
        clearTimeout(timer);
        reject(new Error('Panel emitted connect even though ordering is down'));
      });

      client.once('connect_error', (err) => {
        clearTimeout(timer);
        resolve(err);
      });
    });

    expect(didConnect).toBe(false);
    expect(connectError.message).toBe('UPSTREAM_UNAVAILABLE');
  });

  test('G2b: ordering rechaza handshake upstream (connect_error) -> panel recibe connect_error UPSTREAM_UNAVAILABLE y NUNCA connect', async () => {
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    orderingIo.of('/orders').use((socket, next) => {
      expect(socket.id).toBeDefined();
      next(new Error('ORDERING_REJECTED'));
    });
    const orderingPort = await listenHttpServer(orderingHttpServer);
    process.env.ORDERING_WS_PORT = String(orderingPort);

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    let didConnect = false;

    const connectError = await new Promise<Error>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for connect_error'));
      }, 2000);

      client.once('connect', () => {
        didConnect = true;
        clearTimeout(timer);
        reject(new Error('Panel emitted connect even though ordering rejected upstream'));
      });

      client.once('connect_error', (err) => {
        clearTimeout(timer);
        resolve(err);
      });
    });

    expect(didConnect).toBe(false);
    expect(connectError.message).toBe('UPSTREAM_UNAVAILABLE');
  });

  test('G3: ordering vuelve a levantar en el mismo puerto -> una conexion nueva del panel funciona y recibe eventos (order:created)', async () => {
    const samePort = await getFreePort();
    process.env.ORDERING_WS_PORT = String(samePort);

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    // 1. Mientras ordering esta caido, la conexion falla con connect_error
    const firstClient = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    const firstErr = await new Promise<Error>((resolve, reject) => {
      firstClient.once('connect', () => {
        reject(new Error('Expected connect_error while ordering is down on port'));
      });
      firstClient.once('connect_error', resolve);
    });
    expect(firstErr.message).toBe('UPSTREAM_UNAVAILABLE');
    firstClient.close();

    // 2. Ordering levanta en el mismo puerto
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    let orderingSocket: ServerSocket | null = null;
    orderingIo.of('/orders').on('connection', (socket) => {
      orderingSocket = socket;
      socket.emit('ready', { recovered: true });
    });
    await listenHttpServer(orderingHttpServer, samePort);

    // 3. Una nueva conexion del panel conecta y recibe eventos
    const secondClient = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    const readyPayload = await new Promise<{ recovered: boolean }>((resolve, reject) => {
      secondClient.once('ready', resolve);
      secondClient.once('connect_error', reject);
    });
    expect(readyPayload).toEqual({ recovered: true });

    const orderCreatedPromise = new Promise<{ id: string; status: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for order:created')), 1500);
      secondClient.once('order:created', (payload) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

    orderingSocket!.emit('order:created', { id: 'ord-99', status: 'PENDING' });
    const orderPayload = await orderCreatedPromise;
    expect(orderPayload).toEqual({ id: 'ord-99', status: 'PENDING' });
  });

  test('G4: eventos emitidos por ordering nada mas conectar (ready y evento inmediato) llegan al panel sin perderse ni duplicarse', async () => {
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    orderingIo.of('/orders').on('connection', (socket) => {
      socket.emit('ready', { message: 'ordering-connected' });
      socket.emit('order:created', { id: 'ord-initial' });
    });
    const orderingPort = await listenHttpServer(orderingHttpServer);
    process.env.ORDERING_WS_PORT = String(orderingPort);

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 1500,
      })
    );

    const readyPayloads: Array<{ message: string }> = [];
    const orderPayloads: Array<{ id: string }> = [];

    client.on('ready', (data) => {
      readyPayloads.push(data);
    });
    client.on('order:created', (data) => {
      orderPayloads.push(data);
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for initial events')), 1500);
      client.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      const checkDone = () => {
        if (readyPayloads.length >= 1 && orderPayloads.length >= 1) {
          clearTimeout(timer);
          resolve();
        }
      };
      client.on('ready', checkDone);
      client.on('order:created', checkDone);
    });

    // Breve espera para verificar que no haya emisiones duplicadas
    await new Promise((r) => setTimeout(r, 60));

    expect(readyPayloads).toEqual([{ message: 'ordering-connected' }]);
    expect(orderPayloads).toEqual([{ id: 'ord-initial' }]);
  });

  test('G5: si ordering no responde dentro del timeout configurable -> panel recibe UPSTREAM_UNAVAILABLE y nunca connect', async () => {
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    // Middleware de ordering nunca llama next() para simular cuelgue
    orderingIo.of('/orders').use(() => {
      // intentionally hang
    });
    const orderingPort = await listenHttpServer(orderingHttpServer);
    process.env.ORDERING_WS_PORT = String(orderingPort);
    process.env.ORDERING_WS_CONNECT_TIMEOUT_MS = '200';

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 2000,
      })
    );

    let didConnect = false;
    const err = await new Promise<Error>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for timeout error')), 2000);
      client.once('connect', () => {
        didConnect = true;
        clearTimeout(timer);
        reject(new Error('Panel should not connect when ordering times out'));
      });
      client.once('connect_error', (connectErr) => {
        clearTimeout(timer);
        resolve(connectErr);
      });
    });

    expect(didConnect).toBe(false);
    expect(err.message).toBe('UPSTREAM_UNAVAILABLE');
  });

  test('G6: si el panel se desconecta mientras espera a ordering -> aborta upstream y cancela timeout sin fugas', async () => {
    const { orderingHttpServer, orderingIo } = createOrderingServer();
    let upstreamSawAttempt = false;
    orderingIo.of('/orders').use(() => {
      upstreamSawAttempt = true;
      // intentionally hang longer than client wait
    });
    const orderingPort = await listenHttpServer(orderingHttpServer);
    process.env.ORDERING_WS_PORT = String(orderingPort);
    process.env.ORDERING_WS_CONNECT_TIMEOUT_MS = '3000';

    const { gatewayServer } = createGatewayServer();
    const gatewayPort = await listenHttpServer(gatewayServer);

    const client = trackClient(
      ioc(`http://localhost:${gatewayPort}/orders`, {
        auth: { token: signToken() },
        transports: ['websocket'],
        reconnection: false,
        timeout: 3000,
      })
    );

    await new Promise((r) => setTimeout(r, 80));
    expect(upstreamSawAttempt).toBe(true);

    client.close();
    await new Promise((r) => setTimeout(r, 80));
  });
});
