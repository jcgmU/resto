import { CartUseCases } from '../../src/application/CartUseCases';
import { OrderUseCases } from '../../src/application/OrderUseCases';
import { ValidationError } from '../../src/domain/errors';
import { canMergeCartLines, normalizeNotes } from '../../src/domain/merge';
import {
  InMemoryCartRepository,
  InMemoryCatalogValidationAdapter,
  InMemoryOrderRepository,
  InMemorySessionServiceAdapter,
} from '../../src/infrastructure/fakes/InMemoryOrderingAdapters';

describe('domain/merge: normalizeNotes y canMergeCartLines', () => {
  test('normalizeNotes recorta espacios y devuelve "" para null, undefined o solo espacios', () => {
    expect(normalizeNotes(undefined)).toBe('');
    expect(normalizeNotes(null)).toBe('');
    expect(normalizeNotes('')).toBe('');
    expect(normalizeNotes('   \t\n  ')).toBe('');
    expect(normalizeNotes('  Sin cebolla  ')).toBe('Sin cebolla');
    expect(normalizeNotes('Alergia al mani')).toBe('Alergia al mani');
  });

  test('canMergeCartLines compara producto, modificadores (sin importar orden) y nota normalizada', () => {
    const modsA = [
      { groupId: 'g2', optionId: 'o2' },
      { groupId: 'g1', optionId: 'o1' },
    ];
    const modsB = [
      { groupId: 'g1', optionId: 'o1' },
      { groupId: 'g2', optionId: 'o2' },
    ];

    expect(
      canMergeCartLines(
        { productId: 'p1', modifiers: modsA, notes: '  Sin cebolla  ' },
        { productId: 'p1', modifiers: modsB, notes: 'Sin cebolla' }
      )
    ).toBe(true);

    expect(
      canMergeCartLines(
        { productId: 'p1', modifiers: modsA, notes: 'Sin cebolla' },
        { productId: 'p1', modifiers: modsB, notes: 'Alergia al mani' }
      )
    ).toBe(false);

    expect(
      canMergeCartLines(
        { productId: 'p1', modifiers: modsA, notes: 'Sin cebolla' },
        { productId: 'p1', modifiers: modsB, notes: undefined }
      )
    ).toBe(false);

    expect(
      canMergeCartLines(
        { productId: 'p1', modifiers: modsA, notes: null },
        { productId: 'p1', modifiers: modsB, notes: '   ' }
      )
    ).toBe(true);

    expect(
      canMergeCartLines(
        { productId: 'p1', modifiers: modsA, notes: 'Sin cebolla' },
        { productId: 'p2', modifiers: modsB, notes: 'Sin cebolla' }
      )
    ).toBe(false);
  });
});

describe('Notas por linea en el carrito (unit - CartUseCases + InMemoryCartRepository)', () => {
  const tenantId = 't-notes-unit';
  const sessionId = 's-notes-unit';
  const tableId = 'tbl-notes-1';

  let cartRepo: InMemoryCartRepository;
  let orderRepo: InMemoryOrderRepository;
  let catalogValidation: InMemoryCatalogValidationAdapter;
  let sessionService: InMemorySessionServiceAdapter;
  let cartUseCases: CartUseCases;
  let orderUseCases: OrderUseCases;

  const baseDisplay = {
    productName: 'Hamburguesa Clasica',
    unitPrice: 20,
    modifierNames: [{ groupName: 'Salsas', optionName: 'BBQ', priceDelta: 2 }],
  };
  const baseModifiers = [{ groupId: 'g1', optionId: 'o1' }];

  beforeEach(() => {
    cartRepo = new InMemoryCartRepository();
    orderRepo = new InMemoryOrderRepository();
    catalogValidation = new InMemoryCatalogValidationAdapter();
    catalogValidation.products = [
      {
        productId: 'prod-1',
        name: 'Hamburguesa Clasica',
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
    sessionService = new InMemorySessionServiceAdapter();
    sessionService.setSession({
      tenantId,
      sessionId,
      tableId,
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });

    cartUseCases = new CartUseCases(
      cartRepo,
      undefined,
      sessionService,
      orderRepo,
      undefined,
      catalogValidation
    );
    orderUseCases = new OrderUseCases(
      orderRepo,
      cartRepo,
      catalogValidation,
      undefined,
      undefined,
      sessionService
    );
  });

  test('Caso 1: "Sin cebolla" y despues "Alergia al mani" crean 2 lineas separadas, cada una con su nota', async () => {
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    const cart = await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Alergia al mani',
      display: baseDisplay,
    });

    expect(cart.items).toHaveLength(2);
    const notes = cart.items.map((i) => i.notes).sort();
    expect(notes).toEqual(['Alergia al mani', 'Sin cebolla']);
    expect(cart.items.every((i) => i.quantity === 1)).toBe(true);
    expect(cart.total).toBe(44);
  });

  test('Caso 2: misma nota con espacios alrededor se fusiona en 1 linea con cantidad 2 y nota normalizada', async () => {
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: '  Sin cebolla  ',
      display: baseDisplay,
    });

    const cart = await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(2);
    expect(cart.items[0].notes).toBe('Sin cebolla');
    expect(cart.total).toBe(44);
  });

  test('Caso 3: con nota y despues sin nota -> 2 lineas; otro anadido sin nota se une a la linea sin nota', async () => {
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    const cartAfterTwo = await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      display: baseDisplay,
    });

    expect(cartAfterTwo.items).toHaveLength(2);

    const cartAfterThree = await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: '   ',
      display: baseDisplay,
    });

    expect(cartAfterThree.items).toHaveLength(2);
    const withNote = cartAfterThree.items.find((i) => i.notes === 'Sin cebolla');
    const withoutNote = cartAfterThree.items.find((i) => !i.notes);
    expect(withNote?.quantity).toBe(1);
    expect(withoutNote?.quantity).toBe(2);
    expect(withoutNote?.notes).toBeUndefined();
  });

  test('Caso 4: 8 anadidos simultaneos con dos notas alternas -> 2 lineas de cantidad 4 cada una', async () => {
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

    await Promise.all(
      notesList.map((notes) =>
        cartUseCases.addCartItem.execute({
          tenantId,
          sessionId,
          productId: 'prod-1',
          modifiers: baseModifiers,
          quantity: 1,
          notes,
          display: baseDisplay,
        })
      )
    );

    const cart = await cartUseCases.getCart.execute({ tenantId, sessionId });
    expect(cart.items).toHaveLength(2);
    const lineA = cart.items.find((i) => i.notes === 'Sin cebolla');
    const lineB = cart.items.find((i) => i.notes === 'Alergia al mani');
    expect(lineA?.quantity).toBe(4);
    expect(lineB?.quantity).toBe(4);
  });

  test('Caso 5a: confirmacion que falla al guardar el pedido con otra nota anadida mientras tanto restaura ambas lineas con sus notas', async () => {
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    const originalSave = orderRepo.save.bind(orderRepo);
    jest.spyOn(orderRepo, 'save').mockImplementationOnce(async () => {
      // Mientras la reserva esta activa y antes de fallar persistencia, llega otro item con distinta nota
      await cartUseCases.addCartItem.execute({
        tenantId,
        sessionId,
        productId: 'prod-1',
        modifiers: baseModifiers,
        quantity: 2,
        notes: 'Alergia al mani',
        display: baseDisplay,
      });
      throw new Error('DB_SAVE_FAILED');
    });

    await expect(
      orderUseCases.confirmOrder.execute({ tenantId, sessionId, tableId })
    ).rejects.toThrow('DB_SAVE_FAILED');

    // Restore spy
    (orderRepo.save as jest.Mock).mockImplementation(originalSave);

    const cart = await cartUseCases.getCart.execute({ tenantId, sessionId });
    expect(cart.items).toHaveLength(2);
    const lineA = cart.items.find((i) => i.notes === 'Sin cebolla');
    const lineB = cart.items.find((i) => i.notes === 'Alergia al mani');
    expect(lineA?.quantity).toBe(1);
    expect(lineB?.quantity).toBe(2);
  });

  test('Caso 5b: confirmacion que falla al guardar el pedido con la MISMA nota anadida mientras tanto suma cantidades al restaurar', async () => {
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    jest.spyOn(orderRepo, 'save').mockImplementationOnce(async () => {
      await cartUseCases.addCartItem.execute({
        tenantId,
        sessionId,
        productId: 'prod-1',
        modifiers: baseModifiers,
        quantity: 2,
        notes: '  Sin cebolla  ',
        display: baseDisplay,
      });
      throw new Error('DB_SAVE_FAILED');
    });

    await expect(
      orderUseCases.confirmOrder.execute({ tenantId, sessionId, tableId })
    ).rejects.toThrow('DB_SAVE_FAILED');

    const cart = await cartUseCases.getCart.execute({ tenantId, sessionId });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].notes).toBe('Sin cebolla');
    expect(cart.items[0].quantity).toBe(3);
  });

  test('Caso 6: lineas guardadas con formato anterior (ausente, "", null, y con espacios alrededor) se fusionan con anadido equivalente', async () => {
    const legacyCases: Array<{
      name: string;
      storedNotes: any;
      hasNotesProp: boolean;
      incomingNotes?: string;
    }> = [
      { name: 'notes ausente', storedNotes: undefined, hasNotesProp: false, incomingNotes: undefined },
      { name: 'notes ""', storedNotes: '', hasNotesProp: true, incomingNotes: undefined },
      { name: 'notes null', storedNotes: null, hasNotesProp: true, incomingNotes: undefined },
      { name: 'notes con espacios', storedNotes: '  Sin cebolla  ', hasNotesProp: true, incomingNotes: 'Sin cebolla' },
    ];

    for (const tc of legacyCases) {
      const sId = `s-legacy-${tc.name}`;
      sessionService.setSession({
        tenantId,
        sessionId: sId,
        tableId,
        status: 'active',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      });

      const legacyItem: any = {
        cartItemId: `ci-legacy-${tc.name}`,
        productId: 'prod-1',
        productName: 'Hamburguesa Clasica',
        unitPrice: 20,
        modifiers: [
          { groupId: 'g1', groupName: 'Salsas', optionId: 'o1', optionName: 'BBQ', priceDelta: 2 },
        ],
        quantity: 1,
        addedAt: new Date().toISOString(),
        lineTotal: 22,
      };
      if (tc.hasNotesProp) {
        legacyItem.notes = tc.storedNotes;
      }

      cartRepo.carts.set(`${tenantId}:${sId}`, [legacyItem]);

      const cart = await cartUseCases.addCartItem.execute({
        tenantId,
        sessionId: sId,
        productId: 'prod-1',
        modifiers: baseModifiers,
        quantity: 1,
        notes: tc.incomingNotes,
        display: baseDisplay,
      });

      expect(cart.items).toHaveLength(1);
      expect(cart.items[0].quantity).toBe(2);
    }
  });

  test('Caso 7: PATCH (updateCartItemQuantity) y DELETE (removeCartItem) de una linea dejan la otra intacta', async () => {
    await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    const cartWithTwo = await cartUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Alergia al mani',
      display: baseDisplay,
    });

    expect(cartWithTwo.items).toHaveLength(2);
    const lineOnion = cartWithTwo.items.find((i) => i.notes === 'Sin cebolla')!;
    const linePeanut = cartWithTwo.items.find((i) => i.notes === 'Alergia al mani')!;

    const afterPatch = await cartUseCases.updateCartItemQuantity.execute({
      tenantId,
      sessionId,
      cartItemId: lineOnion.cartItemId,
      quantity: 3,
    });

    expect(afterPatch.items).toHaveLength(2);
    expect(afterPatch.items.find((i) => i.cartItemId === lineOnion.cartItemId)?.quantity).toBe(3);
    expect(afterPatch.items.find((i) => i.cartItemId === linePeanut.cartItemId)?.quantity).toBe(1);
    expect(afterPatch.items.find((i) => i.cartItemId === linePeanut.cartItemId)?.notes).toBe('Alergia al mani');

    const afterDelete = await cartUseCases.removeCartItem.execute({
      tenantId,
      sessionId,
      cartItemId: lineOnion.cartItemId,
    });

    expect(afterDelete.items).toHaveLength(1);
    expect(afterDelete.items[0].cartItemId).toBe(linePeanut.cartItemId);
    expect(afterDelete.items[0].notes).toBe('Alergia al mani');
    expect(afterDelete.items[0].quantity).toBe(1);
  });

  test('Validacion en addCartItem: si notes no es string ni null ni undefined lanza ValidationError', async () => {
    await expect(
      cartUseCases.addCartItem.execute({
        tenantId,
        sessionId,
        productId: 'prod-1',
        modifiers: baseModifiers,
        quantity: 1,
        notes: 123 as any,
        display: baseDisplay,
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      cartUseCases.addCartItem.execute({
        tenantId,
        sessionId,
        productId: 'prod-1',
        modifiers: baseModifiers,
        quantity: 1,
        notes: { text: 'Sin cebolla' } as any,
        display: baseDisplay,
      })
    ).rejects.toThrow(ValidationError);
  });

  test('Fallback sin addItemAtomic respeta notas al fusionar o separar lineas', async () => {
    const partialCartRepo = {
      get: cartRepo.get.bind(cartRepo),
      upsertItem: cartRepo.upsertItem.bind(cartRepo),
      setQuantity: cartRepo.setQuantity.bind(cartRepo),
      removeItem: cartRepo.removeItem.bind(cartRepo),
      clear: cartRepo.clear.bind(cartRepo),
    };
    const fallbackUseCases = new CartUseCases(
      partialCartRepo,
      undefined,
      sessionService,
      orderRepo,
      undefined,
      catalogValidation
    );

    await fallbackUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Sin cebolla',
      display: baseDisplay,
    });

    const cartDiff = await fallbackUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: 'Alergia al mani',
      display: baseDisplay,
    });
    expect(cartDiff.items).toHaveLength(2);

    const cartSame = await fallbackUseCases.addCartItem.execute({
      tenantId,
      sessionId,
      productId: 'prod-1',
      modifiers: baseModifiers,
      quantity: 1,
      notes: '  Sin cebolla  ',
      display: baseDisplay,
    });
    expect(cartSame.items).toHaveLength(2);
    expect(cartSame.items.find((i) => i.notes === 'Sin cebolla')?.quantity).toBe(2);
    expect(cartSame.items.find((i) => i.notes === 'Alergia al mani')?.quantity).toBe(1);
  });
});
