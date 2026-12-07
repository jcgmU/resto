import request from 'supertest';
import { createSessionApp } from '../../src/app';
import {
  InMemoryTableRepository,
  InMemoryTableSessionRepository,
  InMemoryZoneRepository,
} from '../../src/infrastructure/fakes/InMemorySessionAdapters';

const basePolygon = [[0, 0], [2, 0], [2, 2], [0, 2]];
const adjacentPolygon = [[2, 0], [4, 0], [4, 2], [2, 2]];
const disjointPolygon = [[5, 0], [7, 0], [7, 2], [5, 2]];

describe('solapamiento de polígonos de zonas (H3)', () => {
  const headers = { 'x-tenant-id': 'tenant-overlap', 'x-user-role': 'admin' };
  let app: ReturnType<typeof createSessionApp>;

  beforeEach(() => {
    app = createSessionApp({
      tableRepo: new InMemoryTableRepository(),
      sessionRepo: new InMemoryTableSessionRepository(),
      zoneRepo: new InMemoryZoneRepository(),
    });
  });

  it('permite crear una zona y rechaza una segunda con el mismo polígono exacto (422 SPACE_OVERLAP)', async () => {
    const first = await request(app).post('/zones').set(headers).send({ name: 'Salón', polygon: basePolygon });
    expect(first.status).toBe(201);
    expect(first.body.polygon).toEqual(basePolygon);

    const duplicate = await request(app).post('/zones').set(headers).send({ name: 'Salón Duplicado', polygon: basePolygon });
    expect(duplicate.status).toBe(422);
    expect(duplicate.body.error.code).toBe('SPACE_OVERLAP');
    expect(duplicate.body.error.details.code).toBe('SPACE_OVERLAP');
  });

  it('rechaza con 422 SPACE_OVERLAP al hacer PATCH sobre una zona sin polígono o disjunta al polígono ocupado', async () => {
    const first = await request(app).post('/zones').set(headers).send({ name: 'Salón', polygon: basePolygon });
    expect(first.status).toBe(201);

    const withoutPolygon = await request(app).post('/zones').set(headers).send({ name: 'Barra' });
    expect(withoutPolygon.status).toBe(201);

    const patchFromEmpty = await request(app)
      .patch(`/zones/${withoutPolygon.body.id}`)
      .set(headers)
      .send({ polygon: basePolygon });
    expect(patchFromEmpty.status).toBe(422);
    expect(patchFromEmpty.body.error.code).toBe('SPACE_OVERLAP');
    expect(patchFromEmpty.body.error.details.code).toBe('SPACE_OVERLAP');

    const disjoint = await request(app).post('/zones').set(headers).send({ name: 'Terraza', polygon: disjointPolygon });
    expect(disjoint.status).toBe(201);

    const patchFromDisjoint = await request(app)
      .patch(`/zones/${disjoint.body.id}`)
      .set(headers)
      .send({ polygon: basePolygon });
    expect(patchFromDisjoint.status).toBe(422);
    expect(patchFromDisjoint.body.error.code).toBe('SPACE_OVERLAP');
    expect(patchFromDisjoint.body.error.details.code).toBe('SPACE_OVERLAP');
  });

  it('permite crear una zona adyacente que comparte arista con 201', async () => {
    const first = await request(app).post('/zones').set(headers).send({ name: 'Salón', polygon: basePolygon });
    expect(first.status).toBe(201);

    const adjacent = await request(app).post('/zones').set(headers).send({ name: 'Anexo', polygon: adjacentPolygon });
    expect(adjacent.status).toBe(201);
    expect(adjacent.body.polygon).toEqual(adjacentPolygon);
  });
});
