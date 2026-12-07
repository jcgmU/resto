import request from 'supertest';
import nock from 'nock';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { config } from '../src/config';

afterEach(() => nock.cleanAll());

test.each(['post', 'patch'] as const)('%s zona preserva el polígono y la respuesta 422', async (method) => {
  const token = jwt.sign({ userId: 'u1', tenantId: 't1', role: 'ADMIN' }, config.jwtSecret);
  const polygon = [[0, 0], [3, 0], [3, 3], [0, 3]];
  const body = { name: 'Salón', polygon };
  const responseBody = { error: { code: 'SPACE_OVERLAP', details: { code: 'SPACE_OVERLAP', otherSpaceId: 'z2' } } };
  const path = method === 'post' ? '/zones' : '/zones/z1';
  const upstream = nock(config.services.session)[method](path, body).reply(422, responseBody);
  const response = await request(createApp())[method](`/v1${path}`).set('Authorization', `Bearer ${token}`).send(body);
  expect(upstream.isDone()).toBe(true);
  expect(response.status).toBe(422);
  expect(response.body).toEqual(responseBody);
});
