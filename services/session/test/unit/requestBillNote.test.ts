import request from 'supertest';
import { createSessionApp } from '../../src/app';
import {
  OpenTableSessionUseCaseImpl,
  RequestBillSessionUseCaseImpl,
} from '../../src/application/SessionUseCases';
import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryZoneRepository,
  InMemoryReservationRepository,
} from '../../src/infrastructure/fakes/InMemorySessionAdapters';
import { JwtGuestTokenIssuer } from '../../src/infrastructure/security/JwtGuestTokenIssuer';
import { OrderingServiceCallPort } from '../../src/domain/orderingPorts';

describe('U1: Session bill-request propaga note hacia OrderingServiceCallPort', () => {
  describe('Unitario — RequestBillSessionUseCaseImpl', () => {
    let tableRepo: InMemoryTableRepository;
    let sessionRepo: InMemoryTableSessionRepository;
    let tokenIssuer: JwtGuestTokenIssuer;
    let openSession: OpenTableSessionUseCaseImpl;
    let createServiceCallMock: jest.Mock;
    let orderingServiceCall: OrderingServiceCallPort;
    let requestBill: RequestBillSessionUseCaseImpl;

    beforeEach(() => {
      tableRepo = new InMemoryTableRepository();
      sessionRepo = new InMemoryTableSessionRepository();
      tokenIssuer = new JwtGuestTokenIssuer('test-secret');
      openSession = new OpenTableSessionUseCaseImpl(sessionRepo, tableRepo, tokenIssuer, 14400);

      createServiceCallMock = jest.fn().mockResolvedValue({
        id: 'sc-1',
        tenantId: 't-1',
        sessionId: 's-1',
        tableId: 'tb-1',
        type: 'BILL_REQUEST',
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      orderingServiceCall = {
        createServiceCall: createServiceCallMock,
      };
      requestBill = new RequestBillSessionUseCaseImpl(sessionRepo, orderingServiceCall);
    });

    test('Cuando llega note, la incluye al invocar orderingServiceCall.createServiceCall', async () => {
      const opened = await openSession.execute({ tenantId: 't-1', tableId: 'tb-1', qrKey: 'k-1' });
      const sessionId = opened.session.sessionId;

      const result = await requestBill.execute({
        tenantId: 't-1',
        sessionId,
        note: 'Preferencia: Tarjeta datáfono',
      });

      expect(result.status).toBe('billRequested');
      expect(createServiceCallMock).toHaveBeenCalledTimes(1);
      expect(createServiceCallMock).toHaveBeenCalledWith({
        tenantId: 't-1',
        sessionId,
        tableId: 'tb-1',
        type: 'BILL_REQUEST',
        note: 'Preferencia: Tarjeta datáfono',
      });
    });

    test('Cuando no llega note, llama a createServiceCall sin campo note', async () => {
      const opened = await openSession.execute({ tenantId: 't-1', tableId: 'tb-1', qrKey: 'k-1' });
      const sessionId = opened.session.sessionId;

      const result = await requestBill.execute({
        tenantId: 't-1',
        sessionId,
      });

      expect(result.status).toBe('billRequested');
      expect(createServiceCallMock).toHaveBeenCalledTimes(1);
      expect(createServiceCallMock).toHaveBeenCalledWith({
        tenantId: 't-1',
        sessionId,
        tableId: 'tb-1',
        type: 'BILL_REQUEST',
      });
    });
  });

  describe('HTTP — POST /sessions/:id/bill-request', () => {
    function buildAppWithServiceCallSpy() {
      const sessionRepo = new InMemoryTableSessionRepository();
      const zoneRepo = new InMemoryZoneRepository();
      const reservationRepo = new InMemoryReservationRepository();
      const tableRepo = new InMemoryTableRepository(sessionRepo, reservationRepo);

      tableRepo.tables.push({
        tableId: 'table-1',
        tenantId: 'tenant-100',
        label: 'Mesa 1',
        labelKey: 'mesa 1',
        capacity: 4,
        status: 'active',
        qrKey: 'valid-key',
        createdAt: new Date().toISOString(),
      });

      const createServiceCallMock = jest.fn().mockResolvedValue({
        id: 'sc-http-1',
        tenantId: 'tenant-100',
        sessionId: 's-1',
        tableId: 'table-1',
        type: 'BILL_REQUEST',
        status: 'pending',
        createdAt: new Date().toISOString(),
      });

      const app = createSessionApp({
        tableRepo,
        sessionRepo,
        zoneRepo,
        reservationRepo,
        orderingServiceCall: {
          createServiceCall: createServiceCallMock,
        },
      });

      return { app, createServiceCallMock };
    }

    test('POST /sessions/:id/bill-request con note string válida la propaga al puerto', async () => {
      const { app, createServiceCallMock } = buildAppWithServiceCallSpy();

      const openRes = await request(app)
        .post('/sessions/open')
        .send({ tenantId: 'tenant-100', tableId: 'table-1', qrKey: 'valid-key' });
      const sessionId = openRes.body.session.sessionId;

      const billRes = await request(app)
        .post(`/sessions/${sessionId}/bill-request`)
        .set('x-tenant-id', 'tenant-100')
        .set('x-session-id', sessionId)
        .send({ note: '  Preferencia: Efectivo  ' });

      expect(billRes.status).toBe(200);
      expect(billRes.body.status).toBe('billRequested');
      expect(createServiceCallMock).toHaveBeenCalledTimes(1);
      expect(createServiceCallMock).toHaveBeenCalledWith({
        tenantId: 'tenant-100',
        sessionId,
        tableId: 'table-1',
        type: 'BILL_REQUEST',
        note: 'Preferencia: Efectivo',
      });
    });

    test('POST /sessions/:id/bill-request sin note o con note no-string funciona igual sin enviar note', async () => {
      const { app, createServiceCallMock } = buildAppWithServiceCallSpy();

      const openRes = await request(app)
        .post('/sessions/open')
        .send({ tenantId: 'tenant-100', tableId: 'table-1', qrKey: 'valid-key' });
      const sessionId = openRes.body.session.sessionId;

      const billRes = await request(app)
        .post(`/sessions/${sessionId}/bill-request`)
        .set('x-tenant-id', 'tenant-100')
        .set('x-session-id', sessionId)
        .send({ note: 12345 });

      expect(billRes.status).toBe(200);
      expect(billRes.body.status).toBe('billRequested');
      expect(createServiceCallMock).toHaveBeenCalledTimes(1);
      expect(createServiceCallMock).toHaveBeenCalledWith({
        tenantId: 'tenant-100',
        sessionId,
        tableId: 'table-1',
        type: 'BILL_REQUEST',
      });
    });
  });
});
