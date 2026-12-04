import {
  ensureContractEnv,
  getTestPrisma,
  getTestRedis,
  truncateOrderingDb,
  flushOrderingRedis,
  disconnectTestInfra,
  internalRequest,
} from './contract-helper';
import { createOrderingApp } from '../src/app';
import { RedisCartRepository } from '../src/infrastructure/persistence/RedisCartRepository';
import { PrismaOrderRepository } from '../src/infrastructure/persistence/PrismaOrderRepository';
import { PrismaPaymentRepository } from '../src/infrastructure/persistence/PrismaPaymentRepository';
import {
  InMemoryCatalogValidationAdapter,
  InMemorySessionServiceAdapter,
} from '../src/infrastructure/fakes/InMemoryOrderingAdapters';
import { RedisServiceCallRepository } from '../src/infrastructure/persistence/RedisServiceCallRepository';
import { RedisEventPublisher } from '../src/infrastructure/events/RedisEventPublisher';
import { PrismaTransactionCoordinator } from '../src/infrastructure/persistence/PrismaTransactionCoordinator';

describe('Notas por linea en el carrito (Contract Tests - Redis + Postgres reales)', () => {
  let app: any;
  let orderRepo: PrismaOrderRepository;
  let catalogValidation: InMemoryCatalogValidationAdapter;
  const tenantId = 't-cart-notes';
  const sessionId = 's-cart-notes';
  const tableId = 'tbl-notes-contract-1';
  const headers = {
    'x-tenant-id': tenantId,
    'x-session-id': sessionId,
    'x-user-id': 'u-cart-notes',
  };

  const basePayload = {
    productId: 'prod-notes-1',
    quantity: 1,
    modifiers: [{ groupId: 'g1', optionId: 'o1' }],
    display: {
      productName: 'Hamburguesa Notas',
      unitPrice: 20,
      modifierNames: [{ groupName: 'Salsas', optionName: 'BBQ', priceDelta: 2 }],
    },
  };

  beforeAll(async () => {
    await ensureContractEnv();
    const redis = getTestRedis();
    const prisma = getTestPrisma();
    const cartRepo = new RedisCartRepository(redis);
    orderRepo = new PrismaOrderRepository(prisma);
    const paymentRepo = new PrismaPaymentRepository(prisma);
    const txCoordinator = new PrismaTransactionCoordinator(prisma);
    catalogValidation = new InMemoryCatalogValidationAdapter();
    catalogValidation.products = [
      {
        productId: 'prod-notes-1',
        name: 'Hamburguesa Notas',
        price: 20,
        isAvailable: true,
        destination: 'kitchen',
        modifierGroups: [
          {
            groupId: 'g1',
            name: 'Salsas',
            minSelections: 0,
            maxSelections: 2,
            isRequired: false,
            options: [{ optionId: 'o1', name: 'BBQ', priceDelta: 2 }],
          },
        ],
      },
    ];

    const serviceCallRepo = new RedisServiceCallRepository(redis);
    const eventPublisher = new RedisEventPublisher(redis);
    const sessionService = new InMemorySessionServiceAdapter();
    sessionService.setSession({
      tenantId,
      sessionId,
      tableId,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });

    app = createOrderingApp({
      cartRepo,
      orderRepo,
      paymentRepo,
      catalogValidation,
      serviceCallRepo,
      eventPublisher,
      sessionService,
      txCoordinator,
    });
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    await flushOrderingRedis();
    await truncateOrderingDb();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await disconnectTestInfra();
  });

  it('Caso 1: "Sin cebolla" y despues "Alergia al mani" crean 2 lineas separadas con su nota cada una', async () => {
    const res1 = await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });
    expect(res1.status).toBe(201);

    const res2 = await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Alergia al mani' });
    expect(res2.status).toBe(201);

    expect(res2.body.items).toHaveLength(2);
    const notes = res2.body.items.map((i: any) => i.notes).sort();
    expect(notes).toEqual(['Alergia al mani', 'Sin cebolla']);
    expect(res2.body.total).toBe(44);
  });

  it('Caso 2: misma nota con espacios alrededor se fusiona en 1 linea con cantidad 2 y nota normalizada', async () => {
    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: '  Sin cebolla  ' });

    const res2 = await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });

    expect(res2.status).toBe(201);
    expect(res2.body.items).toHaveLength(1);
    expect(res2.body.items[0].quantity).toBe(2);
    expect(res2.body.items[0].notes).toBe('Sin cebolla');
    expect(res2.body.total).toBe(44);
  });

  it('Caso 3: con nota y despues sin nota -> 2 lineas; otro sin nota se une a la que no tiene nota', async () => {
    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });

    const res2 = await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload });
    expect(res2.status).toBe(201);
    expect(res2.body.items).toHaveLength(2);

    const res3 = await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: '   ' });
    expect(res3.status).toBe(201);
    expect(res3.body.items).toHaveLength(2);

    const withNote = res3.body.items.find((i: any) => i.notes === 'Sin cebolla');
    const withoutNote = res3.body.items.find((i: any) => !i.notes);
    expect(withNote?.quantity).toBe(1);
    expect(withoutNote?.quantity).toBe(2);
  });

  it('Caso 4: 8 anadidos simultaneos con dos notas alternas -> 2 lineas de cantidad 4 cada una', async () => {
    const notesList = [
      'Sin cebolla',
      'Alergia al mani',
      'Sin cebolla',
      'Alergia al mani',
      'Sin cebolla',
      'Alergia al mani',
      'Sin cebolla',
      'Alergia al mani',
    ];

    const responses = await Promise.all(
      notesList.map((notes) =>
        internalRequest(app)
          .post('/cart/items')
          .set(headers)
          .send({ ...basePayload, notes })
      )
    );
    for (const res of responses) {
      expect([200, 201]).toContain(res.status);
    }

    const cartRes = await internalRequest(app).get('/cart').set(headers);
    expect(cartRes.status).toBe(200);
    expect(cartRes.body.items).toHaveLength(2);
    const lineA = cartRes.body.items.find((i: any) => i.notes === 'Sin cebolla');
    const lineB = cartRes.body.items.find((i: any) => i.notes === 'Alergia al mani');
    expect(lineA?.quantity).toBe(4);
    expect(lineB?.quantity).toBe(4);
  });

  it('Caso 5a: confirmacion que falla al guardar el pedido en Postgres con otra nota anadida mientras tanto restaura ambas lineas con sus notas', async () => {
    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });

    let injectOnce = true;
    const origGetProducts = catalogValidation.getOrderableProducts.bind(catalogValidation);
    jest
      .spyOn(catalogValidation, 'getOrderableProducts')
      .mockImplementation(async (tId, productIds) => {
        const res = await origGetProducts(tId, productIds);
        if (injectOnce) {
          injectOnce = false;
          // Mientras la reserva ya esta activa en Redis y antes de intentar guardar en Postgres
          await internalRequest(app)
            .post('/cart/items')
            .set(headers)
            .send({ ...basePayload, quantity: 2, notes: 'Alergia al mani' });
        }
        return res;
      });

    jest.spyOn(orderRepo, 'save').mockRejectedValueOnce(new Error('Simulated Postgres save failure'));

    const confirmRes = await internalRequest(app)
      .post('/cart/confirm')
      .set(headers)
      .send({ tableId });
    expect(confirmRes.status).toBe(500);

    const cartRes = await internalRequest(app).get('/cart').set(headers);
    expect(cartRes.status).toBe(200);
    expect(cartRes.body.items).toHaveLength(2);
    const lineA = cartRes.body.items.find((i: any) => i.notes === 'Sin cebolla');
    const lineB = cartRes.body.items.find((i: any) => i.notes === 'Alergia al mani');
    expect(lineA?.quantity).toBe(1);
    expect(lineB?.quantity).toBe(2);
  });

  it('Caso 5b: confirmacion que falla al guardar el pedido en Postgres con la MISMA nota anadida mientras tanto suma cantidades al restaurar', async () => {
    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });

    let injectOnce = true;
    const origGetProducts = catalogValidation.getOrderableProducts.bind(catalogValidation);
    jest
      .spyOn(catalogValidation, 'getOrderableProducts')
      .mockImplementation(async (tId, productIds) => {
        const res = await origGetProducts(tId, productIds);
        if (injectOnce) {
          injectOnce = false;
          await internalRequest(app)
            .post('/cart/items')
            .set(headers)
            .send({ ...basePayload, quantity: 2, notes: '  Sin cebolla  ' });
        }
        return res;
      });

    jest.spyOn(orderRepo, 'save').mockRejectedValueOnce(new Error('Simulated Postgres save failure'));

    const confirmRes = await internalRequest(app)
      .post('/cart/confirm')
      .set(headers)
      .send({ tableId });
    expect(confirmRes.status).toBe(500);

    const cartRes = await internalRequest(app).get('/cart').set(headers);
    expect(cartRes.status).toBe(200);
    expect(cartRes.body.items).toHaveLength(1);
    expect(cartRes.body.items[0].notes).toBe('Sin cebolla');
    expect(cartRes.body.items[0].quantity).toBe(3);
  });

  it('Caso 6: lineas guardadas directamente en Redis con formato anterior (ausente, "", null, y con espacios) se fusionan con anadido equivalente', async () => {
    const redis = getTestRedis();
    const cartKey = `cart:${tenantId}:${sessionId}`;

    const legacyVariants: Array<{
      id: string;
      rawJson: string;
      incomingNotes?: string;
    }> = [
      {
        id: 'ci-legacy-absent',
        rawJson: JSON.stringify({
          cartItemId: 'ci-legacy-absent',
          productId: 'prod-notes-1',
          productName: 'Hamburguesa Notas',
          unitPrice: 20,
          modifiers: [{ groupId: 'g1', groupName: 'Salsas', optionId: 'o1', optionName: 'BBQ', priceDelta: 2 }],
          quantity: 1,
          addedAt: new Date().toISOString(),
          lineTotal: 22,
        }),
        incomingNotes: undefined,
      },
      {
        id: 'ci-legacy-empty',
        rawJson: JSON.stringify({
          cartItemId: 'ci-legacy-empty',
          productId: 'prod-notes-1',
          productName: 'Hamburguesa Notas',
          unitPrice: 20,
          modifiers: [{ groupId: 'g1', groupName: 'Salsas', optionId: 'o1', optionName: 'BBQ', priceDelta: 2 }],
          quantity: 1,
          notes: '',
          addedAt: new Date().toISOString(),
          lineTotal: 22,
        }),
        incomingNotes: undefined,
      },
      {
        id: 'ci-legacy-null',
        rawJson: JSON.stringify({
          cartItemId: 'ci-legacy-null',
          productId: 'prod-notes-1',
          productName: 'Hamburguesa Notas',
          unitPrice: 20,
          modifiers: [{ groupId: 'g1', groupName: 'Salsas', optionId: 'o1', optionName: 'BBQ', priceDelta: 2 }],
          quantity: 1,
          notes: null,
          addedAt: new Date().toISOString(),
          lineTotal: 22,
        }),
        incomingNotes: undefined,
      },
      {
        id: 'ci-legacy-padded',
        rawJson: JSON.stringify({
          cartItemId: 'ci-legacy-padded',
          productId: 'prod-notes-1',
          productName: 'Hamburguesa Notas',
          unitPrice: 20,
          modifiers: [{ groupId: 'g1', groupName: 'Salsas', optionId: 'o1', optionName: 'BBQ', priceDelta: 2 }],
          quantity: 1,
          notes: '  Sin cebolla  ',
          addedAt: new Date().toISOString(),
          lineTotal: 22,
        }),
        incomingNotes: 'Sin cebolla',
      },
    ];

    for (const variant of legacyVariants) {
      await flushOrderingRedis();
      await redis.hset(cartKey, variant.id, variant.rawJson);

      const res = await internalRequest(app)
        .post('/cart/items')
        .set(headers)
        .send(
          variant.incomingNotes !== undefined
            ? { ...basePayload, notes: variant.incomingNotes }
            : { ...basePayload }
        );

      expect(res.status).toBe(201);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].quantity).toBe(2);
    }
  });

  it('Caso 7: PATCH y DELETE de una linea dejan la otra intacta', async () => {
    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });

    const res2 = await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Alergia al mani' });

    expect(res2.body.items).toHaveLength(2);
    const lineOnion = res2.body.items.find((i: any) => i.notes === 'Sin cebolla');
    const linePeanut = res2.body.items.find((i: any) => i.notes === 'Alergia al mani');

    const patchRes = await internalRequest(app)
      .patch(`/cart/items/${lineOnion.cartItemId}`)
      .set(headers)
      .send({ quantity: 3 });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.items).toHaveLength(2);
    expect(patchRes.body.items.find((i: any) => i.cartItemId === lineOnion.cartItemId)?.quantity).toBe(3);
    expect(patchRes.body.items.find((i: any) => i.cartItemId === linePeanut.cartItemId)?.quantity).toBe(1);
    expect(patchRes.body.items.find((i: any) => i.cartItemId === linePeanut.cartItemId)?.notes).toBe('Alergia al mani');

    const delRes = await internalRequest(app)
      .delete(`/cart/items/${lineOnion.cartItemId}`)
      .set(headers);

    expect(delRes.status).toBe(200);
    expect(delRes.body.items).toHaveLength(1);
    expect(delRes.body.items[0].cartItemId).toBe(linePeanut.cartItemId);
    expect(delRes.body.items[0].notes).toBe('Alergia al mani');
    expect(delRes.body.items[0].quantity).toBe(1);
  });

  it('Caso 8: confirmar con dos notas persiste en Postgres ambos items del pedido conservando su nota respectiva', async () => {
    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Sin cebolla' });

    await internalRequest(app)
      .post('/cart/items')
      .set(headers)
      .send({ ...basePayload, notes: 'Alergia al mani' });

    const confirmRes = await internalRequest(app)
      .post('/cart/confirm')
      .set(headers)
      .send({ tableId });

    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.items).toHaveLength(2);

    const prisma = getTestPrisma();
    const orders = await prisma.order.findMany({
      where: { tenantId, sessionId },
      include: { items: true },
    });
    expect(orders).toHaveLength(1);
    expect(orders[0].items).toHaveLength(2);
    const persistedNotes = orders[0].items.map((i) => i.notes).sort();
    expect(persistedNotes).toEqual(['Alergia al mani', 'Sin cebolla']);
  });
});
