import request from 'supertest';
import jwt from 'jsonwebtoken';
import nock from 'nock';
import { createApp } from '../src/app';
import { config } from '../src/config';

describe('Gateway routing - GET /v1/reports/sales/today', () => {
  afterEach(() => {
    nock.cleanAll();
  });

  test.each(['admin', 'manager'])(
    'permite rol %s y hace proxy a ordering /reports/sales/today',
    async (role) => {
      const token = jwt.sign(
        { userId: 'user-1', tenantId: 'tenant-1', role },
        config.jwtSecret
      );

      const upstream = nock(config.services.ordering)
        .get('/reports/sales/today')
        .matchHeader('x-tenant-id', 'tenant-1')
        .matchHeader('x-user-id', 'user-1')
        .matchHeader('x-user-role', role)
        .reply(200, { total: '24.00', tickets: 2, averageTicket: '12.00' });

      const res = await request(createApp())
        .get('/v1/reports/sales/today')
        .set('Authorization', `Bearer ${token}`)
        .set('x-tenant-id', 'spoofed-tenant');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        total: '24.00',
        tickets: 2,
        averageTicket: '12.00',
      });
      expect(upstream.isDone()).toBe(true);
    }
  );

  test.each(['waiter', 'cashier', 'monitor'])(
    'deniega rol %s con 403 FORBIDDEN antes del proxy',
    async (role) => {
      const token = jwt.sign(
        { userId: 'user-1', tenantId: 'tenant-1', role },
        config.jwtSecret
      );

      const res = await request(createApp())
        .get('/v1/reports/sales/today')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.error?.code).toBe('FORBIDDEN');
    }
  );

  test('deniega acceso sin token con 401 UNAUTHORIZED', async () => {
    const res = await request(createApp()).get('/v1/reports/sales/today');

    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('UNAUTHORIZED');
  });
});
