import { CartUseCases } from '../../src/application/CartUseCases';
import {
  InMemoryCartRepository,
  InMemoryCatalogValidationAdapter,
} from '../../src/infrastructure/fakes/InMemoryOrderingAdapters';

describe('U2 — CartUseCases addCartItem: resolución de modificadores y recargos (priceDelta)', () => {
  let cartRepo: InMemoryCartRepository;
  let catalogValidation: InMemoryCatalogValidationAdapter;
  let cartUseCases: CartUseCases;

  beforeEach(() => {
    cartRepo = new InMemoryCartRepository();
    catalogValidation = new InMemoryCatalogValidationAdapter();
    cartUseCases = new CartUseCases(
      cartRepo,
      undefined,
      undefined,
      undefined,
      undefined,
      catalogValidation
    );
  });

  test('dos modificadores distintos con display.modifierNames como string[] resuelven groupName, optionName y priceDelta desde catálogo y actualizan lineTotal y total del carrito', async () => {
    catalogValidation.products = [
      {
        productId: 'prod-burger',
        name: 'Hamburguesa Clásica',
        price: 15,
        isAvailable: true,
        destination: 'kitchen',
        modifierGroups: [
          {
            groupId: 'grp-term',
            name: 'Término',
            minSelections: 1,
            maxSelections: 1,
            isRequired: true,
            options: [
              { optionId: 'opt-med', name: 'Término medio', priceDelta: 1.5 },
            ],
          },
          {
            groupId: 'grp-extras',
            name: 'Extras',
            minSelections: 0,
            maxSelections: 3,
            isRequired: false,
            options: [
              { optionId: 'opt-cheese', name: 'Queso extra', priceDelta: 2.5 },
            ],
          },
        ],
      },
    ];

    const cart = await cartUseCases.addCartItem.execute({
      tenantId: 'tenant-1',
      sessionId: 'session-1',
      productId: 'prod-burger',
      modifiers: [
        { groupId: 'grp-term', optionId: 'opt-med' },
        { groupId: 'grp-extras', optionId: 'opt-cheese' },
      ],
      quantity: 2,
      display: {
        productName: 'Hamburguesa Clásica',
        unitPrice: 15,
        modifierNames: ['Término medio', 'Queso extra'] as any,
      },
    });

    expect(cart.items).toHaveLength(1);
    const item = cart.items[0];
    expect(item.modifiers).toEqual([
      {
        groupId: 'grp-term',
        groupName: 'Término',
        optionId: 'opt-med',
        optionName: 'Término medio',
        priceDelta: 1.5,
      },
      {
        groupId: 'grp-extras',
        groupName: 'Extras',
        optionId: 'opt-cheese',
        optionName: 'Queso extra',
        priceDelta: 2.5,
      },
    ]);
    // (15 + 1.5 + 2.5) * 2 = 38
    expect(item.lineTotal).toBe(38);
    expect(cart.total).toBe(38);
  });

  test('fallback cuando el catálogo no tiene una opción usa display.modifierNames[index] en la misma posición sin rechazar', async () => {
    catalogValidation.products = [
      {
        productId: 'prod-burger',
        name: 'Hamburguesa Clásica',
        price: 15,
        isAvailable: true,
        destination: 'kitchen',
        modifierGroups: [
          {
            groupId: 'grp-term',
            name: 'Término',
            minSelections: 1,
            maxSelections: 1,
            isRequired: true,
            options: [
              { optionId: 'opt-med', name: 'Término medio', priceDelta: 1 },
            ],
          },
        ],
      },
    ];

    const cart = await cartUseCases.addCartItem.execute({
      tenantId: 'tenant-1',
      sessionId: 'session-fallback',
      productId: 'prod-burger',
      modifiers: [
        { groupId: 'grp-term', optionId: 'opt-med' },
        { groupId: 'grp-missing', optionId: 'opt-missing' },
      ],
      quantity: 2,
      display: {
        productName: 'Hamburguesa Clásica',
        unitPrice: 15,
        modifierNames: ['Ignorado por catálogo', 'Sin cebolla'] as any,
      },
    });

    expect(cart.items).toHaveLength(1);
    const item = cart.items[0];
    expect(item.modifiers).toEqual([
      {
        groupId: 'grp-term',
        groupName: 'Término',
        optionId: 'opt-med',
        optionName: 'Término medio',
        priceDelta: 1,
      },
      {
        groupId: 'grp-missing',
        groupName: 'Modificador',
        optionId: 'opt-missing',
        optionName: 'Sin cebolla',
        priceDelta: 0,
      },
    ]);
    // (15 + 1 + 0) * 2 = 32
    expect(item.lineTotal).toBe(32);
    expect(cart.total).toBe(32);
  });

  test('fallback sin catálogo soporta tanto string[] como objetos { groupName, optionName, priceDelta }[] en su misma posición', async () => {
    const cartUseCasesNoCatalog = new CartUseCases(cartRepo);

    const cartStrings = await cartUseCasesNoCatalog.addCartItem.execute({
      tenantId: 'tenant-1',
      sessionId: 'session-strings',
      productId: 'prod-drink',
      modifiers: [
        { groupId: 'grp-size', optionId: 'opt-lg' },
        { groupId: 'grp-ice', optionId: 'opt-no-ice' },
      ],
      quantity: 1,
      display: {
        productName: 'Limonada',
        unitPrice: 5,
        modifierNames: ['Grande', 'Sin hielo'] as any,
      },
    });

    expect(cartStrings.items[0].modifiers).toEqual([
      {
        groupId: 'grp-size',
        groupName: 'Modificador',
        optionId: 'opt-lg',
        optionName: 'Grande',
        priceDelta: 0,
      },
      {
        groupId: 'grp-ice',
        groupName: 'Modificador',
        optionId: 'opt-no-ice',
        optionName: 'Sin hielo',
        priceDelta: 0,
      },
    ]);

    const cartObjects = await cartUseCasesNoCatalog.addCartItem.execute({
      tenantId: 'tenant-1',
      sessionId: 'session-objects',
      productId: 'prod-drink',
      modifiers: [
        { groupId: 'grp-size', optionId: 'opt-lg' },
        { groupId: 'grp-ice', optionId: 'opt-no-ice' },
      ],
      quantity: 3,
      display: {
        productName: 'Limonada',
        unitPrice: 10,
        modifierNames: [
          { groupName: 'Tamaño', optionName: 'Grande', priceDelta: 2 },
          { groupName: 'Hielo', optionName: 'Sin hielo', priceDelta: 0.5 },
        ],
      },
    });

    expect(cartObjects.items[0].modifiers).toEqual([
      {
        groupId: 'grp-size',
        groupName: 'Tamaño',
        optionId: 'opt-lg',
        optionName: 'Grande',
        priceDelta: 2,
      },
      {
        groupId: 'grp-ice',
        groupName: 'Hielo',
        optionId: 'opt-no-ice',
        optionName: 'Sin hielo',
        priceDelta: 0.5,
      },
    ]);
    // (10 + 2 + 0.5) * 3 = 37.5
    expect(cartObjects.items[0].lineTotal).toBe(37.5);
    expect(cartObjects.total).toBe(37.5);
  });
});
