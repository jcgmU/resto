import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import TerminalMeseroPage from '../src/app/(terminal)/terminal-mesero/page';
import { ApiClient } from '../src/lib/api';
import * as waiterApi from '../src/lib/api/waiter';

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
  usePathname: () => '/terminal-mesero',
}));

const socketHandlers: Record<string, () => void> = {};

jest.mock('../src/lib/realtime', () => ({
  connectOrdersSocket: () => ({
    on: jest.fn((event: string, cb: () => void) => {
      socketHandlers[event] = cb;
    }),
    off: jest.fn(),
    disconnect: jest.fn(),
  }),
}));

jest.mock('../src/lib/api/waiter', () => {
  const actual = jest.requireActual('../src/lib/api/waiter');
  return {
    ...actual,
    fetchTables: jest.fn(),
    fetchZones: jest.fn(),
    fetchMenu: jest.fn(),
    staffOpenSession: jest.fn(),
    syncAndConfirmWaiterOrder: jest.fn(),
    discardPendingWaiterCart: jest.fn(),
    getAuthenticatedStaffUser: jest.fn(() => 'Carlos Mesero'),
  };
});

const mockedWaiterApi = waiterApi as jest.Mocked<typeof waiterApi>;

const sampleZones = [
  { id: 'zone-1', name: 'Salón', sortOrder: 1, active: true, staffIds: ['u-waiter-1'] },
];

const sampleTables = [
  { tableId: 'tbl-1', label: '1', capacity: 4, zoneId: 'zone-1', status: 'AVAILABLE' as const },
];

const sampleProducts: waiterApi.WaiterProduct[] = [
  {
    id: 'prod-steak',
    name: 'Churrasco 300g',
    price: 42000,
    isAvailable: true,
    categoryId: 'cat-1',
    category: { id: 'cat-1', name: 'Parrilla' },
    modifierGroups: [
      {
        id: 'grp-term',
        name: 'Término de cocción',
        minSelections: 1,
        maxSelections: 1,
        isRequired: true,
        options: [
          { id: 'opt-medio', groupId: 'grp-term', name: 'Término Medio', priceDelta: 0, isDefault: false },
          { id: 'opt-tres-cuartos', groupId: 'grp-term', name: 'Tres Cuartos', priceDelta: 0, isDefault: false },
        ],
      },
      {
        id: 'grp-extras',
        name: 'Adiciones',
        minSelections: 0,
        maxSelections: 2,
        isRequired: false,
        options: [
          { id: 'opt-queso', groupId: 'grp-extras', name: 'Queso fundido', priceDelta: 5000, isDefault: false },
          { id: 'opt-tocineta', groupId: 'grp-extras', name: 'Tocineta', priceDelta: 6000, isDefault: false },
        ],
      },
    ],
  },
  {
    id: 'prod-soda',
    name: 'Limonada Natural',
    price: 8000,
    isAvailable: true,
    categoryId: 'cat-2',
    category: { id: 'cat-2', name: 'Bebidas' },
    modifierGroups: [],
  },
];

async function openTableOrderModal() {
  render(<TerminalMeseroPage />);
  const openBtn = await screen.findByRole('button', { name: /Tomar Pedido/i });
  fireEvent.click(openBtn);
  await screen.findByRole('dialog');
}

function clickCatalogAdd(productName: string) {
  const productTitle = screen.getByText(productName);
  const row = productTitle.closest('div')?.parentElement;
  if (!row) throw new Error(`Row not found for ${productName}`);
  const addBtn = within(row).getByRole('button', { name: /\+ Agregar/i });
  fireEvent.click(addBtn);
}

describe('Terminal de Mesero — Modificadores y banner de error en footer (G2 & G3)', () => {
  let apiRequestSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    ApiClient.token = 'valid-token';
    localStorage.setItem(
      'resto_user',
      JSON.stringify({ id: 'u-waiter-1', email: 'mesero@resto.com', displayName: 'Carlos Mesero', role: 'WAITER' })
    );

    mockedWaiterApi.fetchTables.mockResolvedValue(sampleTables as any);
    mockedWaiterApi.fetchZones.mockResolvedValue(sampleZones as any);
    mockedWaiterApi.fetchMenu.mockResolvedValue({
      categories: [
        { id: 'cat-1', name: 'Parrilla', sortOrder: 1 },
        { id: 'cat-2', name: 'Bebidas', sortOrder: 2 },
      ],
      products: sampleProducts,
    });
    mockedWaiterApi.syncAndConfirmWaiterOrder.mockResolvedValue({ orderId: 'ord-1' });
    mockedWaiterApi.discardPendingWaiterCart.mockResolvedValue(undefined);

    apiRequestSpy = jest.spyOn(ApiClient, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint.includes('/v1/sessions')) {
        return [{ sessionId: 'sess-1', tableId: 'tbl-1', status: 'active' }];
      }
      if (endpoint.includes('/v1/service-calls')) {
        return [];
      }
      if (endpoint.includes('/v1/orders')) {
        return [];
      }
      return [];
    });
  });

  afterEach(() => {
    apiRequestSpy.mockRestore();
  });

  test('G2.1: Plato con modificador obligatorio abre picker inline y deshabilita "Agregar" hasta elegir opción', async () => {
    await openTableOrderModal();

    clickCatalogAdd('Churrasco 300g');

    expect(screen.getByText(/Término de cocción/i)).toBeInTheDocument();
    expect(screen.getByText(/\(Obligatorio\)/i)).toBeInTheDocument();

    const confirmPickerBtn = screen.getByRole('button', { name: /^Agregar$/i });
    expect(confirmPickerBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Término Medio'));
    expect(confirmPickerBtn).toBeEnabled();
  });

  test('G2.2 y G2.3: Al elegir opciones con priceDelta y confirmar, la comanda muestra resumen, total incluye priceDelta y Enviar a Cocina envía modifiers', async () => {
    await openTableOrderModal();

    clickCatalogAdd('Churrasco 300g');
    fireEvent.click(screen.getByLabelText('Término Medio'));
    fireEvent.click(screen.getByLabelText('Queso fundido'));

    fireEvent.click(screen.getByRole('button', { name: /^Agregar$/i }));

    // Resumen de modificadores visible en la comanda
    expect(screen.getByText(/Término Medio, Queso fundido/i)).toBeInTheDocument();

    // Total incluye priceDelta: 42.000 + 5.000 = 47.000
    const submitBtn = screen.getByRole('button', { name: /Enviar a Cocina/i });
    expect(submitBtn.textContent).toMatch(/47[.,]000/);

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockedWaiterApi.syncAndConfirmWaiterOrder).toHaveBeenCalledTimes(1);
    });

    const [sessionId, items] = mockedWaiterApi.syncAndConfirmWaiterOrder.mock.calls[0];
    expect(sessionId).toBe('sess-1');
    expect(items).toHaveLength(1);
    expect(items[0].productId).toBe('prod-steak');
    expect(items[0].unitPrice).toBe(42000);
    expect(items[0].modifiers).toEqual([
      {
        groupId: 'grp-term',
        groupName: 'Término de cocción',
        optionId: 'opt-medio',
        optionName: 'Término Medio',
        priceDelta: 0,
      },
      {
        groupId: 'grp-extras',
        groupName: 'Adiciones',
        optionId: 'opt-queso',
        optionName: 'Queso fundido',
        priceDelta: 5000,
      },
    ]);
  });

  test('G2.4: Plato sin modificadores se agrega directo a la comanda sin abrir picker', async () => {
    await openTableOrderModal();

    clickCatalogAdd('Limonada Natural');

    expect(screen.queryByRole('button', { name: /^Agregar$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/1x Limonada Natural/i)).toBeInTheDocument();
  });

  test('G2.5: Mismo plato con mismos modificadores suma cantidad; con modificadores distintos crea línea separada', async () => {
    await openTableOrderModal();

    // 1a vez: Término Medio
    clickCatalogAdd('Churrasco 300g');
    fireEvent.click(screen.getByLabelText('Término Medio'));
    fireEvent.click(screen.getByRole('button', { name: /^Agregar$/i }));

    // 2a vez: Término Medio (mismos modificadores -> incrementa a 2x)
    clickCatalogAdd('Churrasco 300g');
    fireEvent.click(screen.getByLabelText('Término Medio'));
    fireEvent.click(screen.getByRole('button', { name: /^Agregar$/i }));

    // 3a vez: Tres Cuartos (modificadores distintos -> nueva línea 1x)
    clickCatalogAdd('Churrasco 300g');
    fireEvent.click(screen.getByLabelText('Tres Cuartos'));
    fireEvent.click(screen.getByRole('button', { name: /^Agregar$/i }));

    expect(screen.getByText(/Comanda actual \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText(/2x Churrasco 300g/i)).toBeInTheDocument();
    expect(screen.getByText(/1x Churrasco 300g/i)).toBeInTheDocument();
    expect(screen.getByText('Término Medio')).toBeInTheDocument();
    expect(screen.getByText('Tres Cuartos')).toBeInTheDocument();
  });

  test('G3: Error 400 MODIFIER_REQUIRED muestra alert en el footer junto a "Enviar a Cocina" y conserva todas las líneas intactas', async () => {
    const serverError = Object.assign(
      new Error('Falta seleccionar Término de cocción'),
      { status: 400, code: 'MODIFIER_REQUIRED' }
    );
    mockedWaiterApi.syncAndConfirmWaiterOrder.mockRejectedValueOnce(serverError);

    await openTableOrderModal();

    // Agregar dos platos
    clickCatalogAdd('Limonada Natural');
    clickCatalogAdd('Churrasco 300g');
    fireEvent.click(screen.getByLabelText('Término Medio'));
    fireEvent.click(screen.getByRole('button', { name: /^Agregar$/i }));

    const submitBtn = screen.getByRole('button', { name: /Enviar a Cocina/i });
    fireEvent.click(submitBtn);

    const footer = submitBtn.closest('.bento-modal__footer') as HTMLElement;
    expect(footer).toBeTruthy();

    const alert = await within(footer).findByRole('alert');
    expect(alert).toHaveTextContent(/no se envi[oó]/i);
    expect(alert).toHaveTextContent(/comanda/i);
    expect(alert).toHaveTextContent(/Falta seleccionar Término de cocción/i);

    // Todas las líneas siguen intactas en la comanda
    expect(screen.getByText(/Comanda actual \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText(/1x Limonada Natural/i)).toBeInTheDocument();
    expect(screen.getByText(/1x Churrasco 300g/i)).toBeInTheDocument();
  });

  test('J1: Plato de 58.000 con modificador de +4.000 muestra 62.000 en comanda y envía unitPrice base 58000 (sin doble cobro)', async () => {
    const bife: waiterApi.WaiterProduct = {
      id: 'prod-bife',
      name: 'Bife de Chorizo',
      price: 58000,
      isAvailable: true,
      categoryId: 'cat-1',
      category: { id: 'cat-1', name: 'Parrilla' },
      modifierGroups: [
        {
          id: 'grp-adiciones',
          name: 'Adiciones',
          minSelections: 0,
          maxSelections: 2,
          isRequired: false,
          options: [
            { id: 'opt-queso-extra', groupId: 'grp-adiciones', name: 'Queso extra', priceDelta: 4000, isDefault: false },
          ],
        },
      ],
    };
    mockedWaiterApi.fetchMenu.mockResolvedValueOnce({
      categories: [
        { id: 'cat-1', name: 'Parrilla', sortOrder: 1 },
        { id: 'cat-2', name: 'Bebidas', sortOrder: 2 },
      ],
      products: [bife, sampleProducts[1]],
    });

    await openTableOrderModal();

    clickCatalogAdd('Bife de Chorizo');
    fireEvent.click(screen.getByLabelText(/Queso extra/i));
    fireEvent.click(screen.getByRole('button', { name: /^Agregar$/i }));

    // La comanda muestra 62.000 y el total en el botón es 62.000
    const submitBtnBeforeDrink = screen.getByRole('button', { name: /Enviar a Cocina/i });
    expect(submitBtnBeforeDrink.textContent).toMatch(/62[.,]000/);

    // Agregar también plato sin modificadores (8.000)
    clickCatalogAdd('Limonada Natural');

    fireEvent.click(screen.getByRole('button', { name: /Enviar a Cocina/i }));

    await waitFor(() => {
      expect(mockedWaiterApi.syncAndConfirmWaiterOrder).toHaveBeenCalledTimes(1);
    });

    const [, items] = mockedWaiterApi.syncAndConfirmWaiterOrder.mock.calls[0];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      productId: 'prod-bife',
      unitPrice: 58000,
    });
    expect(items[1]).toMatchObject({
      productId: 'prod-soda',
      unitPrice: 8000,
    });
  });

  test('J2: Si loadData falla con el modal abierto, NO muestra "La comanda no se envió"', async () => {
    ApiClient.token = 'test-token';
    await openTableOrderModal();

    clickCatalogAdd('Limonada Natural');
    expect(socketHandlers['order:status-changed']).toBeDefined();

    mockedWaiterApi.fetchTables.mockImplementationOnce(() => {
      throw new Error('Error al cargar datos');
    });

    await act(async () => {
      socketHandlers['order:status-changed']();
    });

    expect(await screen.findByText(/Error al cargar datos/i)).toBeInTheDocument();
    expect(screen.queryByText(/La comanda no se envi[oó]/i)).not.toBeInTheDocument();
  });
});
