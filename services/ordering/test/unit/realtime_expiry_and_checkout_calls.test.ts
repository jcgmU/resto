import http from 'http';
import jwt from 'jsonwebtoken';
import { io as Client, Socket as ClientSocket } from 'socket.io-client';
import { SocketIoRealtimeEmitter } from '../../src/infrastructure/realtime/SocketIoRealtimeEmitter';
import { ConfirmCheckout } from '../../src/application/ConfirmCheckout';
import {
  InMemoryOrderRepository,
  InMemoryPaymentRepository,
  InMemorySessionServiceAdapter,
  InMemoryCartRepository,
  InMemoryServiceCallRepository,
  InMemoryEventPublisher,
} from '../../src/infrastructure/fakes/InMemoryOrderingAdapters';
import { OrderDTO, ServiceCallDTO } from '@packages/shared-types';

const TEST_JWT_SECRET = 'test-realtime-expiry-secret-key-32chars!';

describe('U2 — Socket JWT expiry disconnect (O1, O2) & ConfirmCheckout service-call.resolved (O3, O4)', () => {
  describe('O1 & O2: SocketIoRealtimeEmitter JWT exp disconnect', () => {
    let server: http.Server;
    let emitter: SocketIoRealtimeEmitter;
    let socketUrl: string;
    const openSockets: ClientSocket[] = [];

    beforeEach(async () => {
      server = http.createServer();
      emitter = new SocketIoRealtimeEmitter(server, TEST_JWT_SECRET);
      await new Promise<void>((resolve) => server.listen(0, resolve));
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      socketUrl = `http://localhost:${port}/orders`;
    });

    afterEach(async () => {
      for (const s of openSockets) {
        if (s.connected) {
          s.disconnect();
        }
        s.close();
      }
      openSockets.length = 0;
      await emitter.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    test('O1: cliente con token que caduca en 2s se desconecta automaticamente al caducar y no recibe eventos posteriores', async () => {
      const shortToken = jwt.sign(
        { sub: 'u-staff-1', tenantId: 't-exp', role: 'staff' },
        TEST_JWT_SECRET,
        { expiresIn: '2s' }
      );

      const client = Client(socketUrl, {
        auth: { token: shortToken },
        forceNew: true,
        reconnection: false,
      });
      openSockets.push(client);

      await new Promise<void>((resolve, reject) => {
        client.once('connect', () => resolve());
        client.once('connect_error', (err) => reject(err));
      });

      const received: unknown[] = [];
      client.on('order:created', (payload) => received.push(payload));

      // Antes de caducar, recibe eventos del restaurante
      emitter.emitToTenant('t-exp', 'order:created', { orderId: 'before-expiry' });
      await new Promise((r) => setTimeout(r, 100));
      expect(received).toHaveLength(1);

      // Esperar desconexion automatica al caducar el token (timeout 4s)
      const disconnectReason = await new Promise<string>((resolve, reject) => {
        const failTimer = setTimeout(() => {
          reject(new Error('El socket no se desconecto automaticamente tras expirar el JWT'));
        }, 4000);
        client.once('disconnect', (reason) => {
          clearTimeout(failTimer);
          resolve(reason);
        });
      });

      expect(disconnectReason).toBe('io server disconnect');
      expect(client.connected).toBe(false);

      // Emitir evento despues de la desconexion: el cliente NO debe recibirlo
      emitter.emitToTenant('t-exp', 'order:created', { orderId: 'after-expiry' });
      await new Promise((r) => setTimeout(r, 150));
      expect(received).toHaveLength(1);
    }, 10000);

    test('O2: tras desconexion por caducidad, conectar con un token nuevo valido vuelve a recibir eventos del restaurante', async () => {
      const shortToken = jwt.sign(
        { sub: 'u-staff-1', tenantId: 't-exp-2', role: 'staff' },
        TEST_JWT_SECRET,
        { expiresIn: '2s' }
      );

      const firstClient = Client(socketUrl, {
        auth: { token: shortToken },
        forceNew: true,
        reconnection: false,
      });
      openSockets.push(firstClient);

      await new Promise<void>((resolve, reject) => {
        firstClient.once('connect', () => resolve());
        firstClient.once('connect_error', (err) => reject(err));
      });

      await new Promise<void>((resolve, reject) => {
        const failTimer = setTimeout(() => {
          reject(new Error('El primer socket no se desconecto automaticamente tras expirar el JWT'));
        }, 4000);
        firstClient.once('disconnect', () => {
          clearTimeout(failTimer);
          resolve();
        });
      });

      expect(firstClient.connected).toBe(false);

      // Conectar nuevo cliente con token fresco valido
      const freshToken = jwt.sign(
        { sub: 'u-staff-1', tenantId: 't-exp-2', role: 'staff' },
        TEST_JWT_SECRET,
        { expiresIn: '5m' }
      );

      const secondClient = Client(socketUrl, {
        auth: { token: freshToken },
        forceNew: true,
        reconnection: false,
      });
      openSockets.push(secondClient);

      await new Promise<void>((resolve, reject) => {
        secondClient.once('connect', () => resolve());
        secondClient.once('connect_error', (err) => reject(err));
      });

      const received: unknown[] = [];
      secondClient.on('order:created', (payload) => received.push(payload));

      emitter.emitToTenant('t-exp-2', 'order:created', { orderId: 'after-reconnect' });
      await new Promise((r) => setTimeout(r, 150));

      expect(received).toHaveLength(1);
      expect(received[0]).toEqual({ orderId: 'after-reconnect' });
    }, 10000);
  });

  describe('O3 & O4: ConfirmCheckout publica service-call.resolved por cada llamada pendiente de la sesion', () => {
    let orderRepo: InMemoryOrderRepository;
    let paymentRepo: InMemoryPaymentRepository;
    let sessionService: InMemorySessionServiceAdapter;
    let cartRepo: InMemoryCartRepository;
    let serviceCallRepo: InMemoryServiceCallRepository;
    let eventPublisher: InMemoryEventPublisher;
    let confirmCheckout: ConfirmCheckout;

    const makeOrder = (id: string, sessionId: string): OrderDTO => ({
      id,
      tenantId: 't-1',
      sessionId,
      tableId: 'tb-1',
      status: 'DELIVERED',
      total: 40,
      items: [],
      createdAt: new Date().toISOString(),
    });

    const makeCall = (callId: string, sessionId: string): ServiceCallDTO => ({
      callId,
      tenantId: 't-1',
      sessionId,
      tableId: 'tb-1',
      type: 'WAITER_CALL',
      status: 'pending',
      createdAt: new Date().toISOString(),
    });

    beforeEach(() => {
      orderRepo = new InMemoryOrderRepository();
      paymentRepo = new InMemoryPaymentRepository();
      sessionService = new InMemorySessionServiceAdapter();
      cartRepo = new InMemoryCartRepository();
      serviceCallRepo = new InMemoryServiceCallRepository();
      eventPublisher = new InMemoryEventPublisher();

      confirmCheckout = new ConfirmCheckout(
        orderRepo,
        paymentRepo,
        sessionService,
        cartRepo,
        serviceCallRepo,
        eventPublisher
      );
    });

    test('O3: cobrar una sesion con 2 llamadas pendientes publica exactamente 2 eventos service-call.resolved de esa sesion y ninguno de otra sesion', async () => {
      await orderRepo.save('t-1', makeOrder('ord-1', 's-1'));
      await serviceCallRepo.save('t-1', makeCall('call-s1-a', 's-1'), 3600);
      await serviceCallRepo.save('t-1', makeCall('call-s1-b', 's-1'), 3600);
      await serviceCallRepo.save('t-1', makeCall('call-other-session', 's-other'), 3600);

      const result = await confirmCheckout.execute({
        tenantId: 't-1',
        sessionId: 's-1',
        tableId: 'tb-1',
        method: 'CASH',
        recordedBy: 'staff-1',
      });

      expect(result.payment).toBeDefined();
      expect(result.payment.amount).toBe(40);

      const resolvedEvents = eventPublisher.serviceCallEvents.filter(
        (e) => e.tenantId === 't-1' && e.event.type === 'service-call.resolved'
      );
      expect(resolvedEvents).toHaveLength(2);
      const resolvedCallIds = resolvedEvents.map((e) => e.event.call.callId).sort();
      expect(resolvedCallIds).toEqual(['call-s1-a', 'call-s1-b']);
      resolvedEvents.forEach((e) => {
        expect(e.event.call.status).toBe('resolved');
        expect(e.event.occurredAt).toBeDefined();
      });

      // La llamada de otra sesion sigue pendiente y no se publico evento para ella
      const otherCall = await serviceCallRepo.findById('t-1', 'call-other-session');
      expect(otherCall?.status).toBe('pending');
    });

    test('O4: si falla la publicacion de la 1a llamada, la 2a igual se publica y el cobro termina bien', async () => {
      await orderRepo.save('t-1', makeOrder('ord-2', 's-2'));
      await serviceCallRepo.save('t-1', makeCall('call-s2-1', 's-2'), 3600);
      await serviceCallRepo.save('t-1', makeCall('call-s2-2', 's-2'), 3600);

      let callCount = 0;
      const originalPublish = eventPublisher.publishServiceCallEvent.bind(eventPublisher);
      eventPublisher.publishServiceCallEvent = async (tenantId, event) => {
        callCount += 1;
        if (callCount === 1) {
          throw new Error('Redis publish failure on first service call');
        }
        return originalPublish(tenantId, event);
      };

      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const result = await confirmCheckout.execute({
          tenantId: 't-1',
          sessionId: 's-2',
          tableId: 'tb-1',
          method: 'CARD',
          recordedBy: 'staff-1',
        });

        expect(result.payment).toBeDefined();
        expect(result.payment.amount).toBe(40);
        expect(result.bill.total).toBe(40);

        // El 1er publish fallo, pero el 2o se ejecuto y publico correctamente
        expect(callCount).toBe(2);
        const published = eventPublisher.serviceCallEvents.filter(
          (e) => e.tenantId === 't-1' && e.event.type === 'service-call.resolved'
        );
        expect(published).toHaveLength(1);
        expect(published[0].event.call.callId).toBe('call-s2-2');
      } finally {
        warnSpy.mockRestore();
      }
    });
  });
});
