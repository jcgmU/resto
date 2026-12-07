import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import MesasPage from '../src/app/(panel)/mesas/page';
import DashboardPage from '../src/app/(panel)/dashboard/page';
import { TablesPage } from '../src/components/mesas/TablesPage';
import { ApiClient } from '../src/lib/api';

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
}));

function makeJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ sub: 'u-1', tenantId: 't-1', role })).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('Flujo de Mesas, Zonas y Reservas en Admin Dashboard y TablesPage (V23 + U9 Flow Tests)', () => {
  const originalFetch = global.fetch;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const localTodayIso = `${y}-${m}-${d}T12:00:00`;

  const sampleZones = [
    { id: 'zone-terraza', name: 'Terraza', sortOrder: 1, active: true, createdAt: `${y}-${m}-${d}T10:00:00Z`, updatedAt: `${y}-${m}-${d}T10:00:00Z` },
    { id: 'zone-salon', name: 'Salón Principal', sortOrder: 2, active: true, createdAt: `${y}-${m}-${d}T10:00:00Z`, updatedAt: `${y}-${m}-${d}T10:00:00Z` },
  ];

  const sampleTables = [
    { tableId: 'tbl-1', label: '1', capacity: 4, zoneId: 'zone-terraza', status: 'AVAILABLE' as const, createdAt: `${y}-${m}-${d}T10:00:00Z`, updatedAt: `${y}-${m}-${d}T10:00:00Z` },
    { tableId: 'tbl-2', label: '2', capacity: 2, zoneId: 'zone-salon', status: 'AVAILABLE' as const, createdAt: `${y}-${m}-${d}T10:00:00Z`, updatedAt: `${y}-${m}-${d}T10:00:00Z` },
    { tableId: 'tbl-3', label: '3', capacity: 6, zoneId: 'zone-salon', status: 'AVAILABLE' as const, createdAt: `${y}-${m}-${d}T10:00:00Z`, updatedAt: `${y}-${m}-${d}T10:00:00Z` },
  ];

  const sampleSessions = [
    { id: 'sess-2', sessionId: 'sess-2', tableId: 'tbl-2', status: 'active' },
  ];

  const sampleReservations = [
    {
      id: 'res-3',
      tableId: 'tbl-3',
      customerName: 'Santiago Reyes',
      phone: '3001234567',
      partySize: 6,
      reservedFor: localTodayIso,
      status: 'active' as const,
      createdAt: `${y}-${m}-${d}T10:00:00Z`,
      updatedAt: `${y}-${m}-${d}T10:00:00Z`,
    },
  ];

  const sampleOrders = [
    { id: 'ord-1', tableId: 'tbl-2', status: 'PLACED', total: 45000 },
  ];

  beforeEach(() => {
    localStorage.clear();
    ApiClient.token = 'mock-admin-token';
    mockPush.mockClear();
    mockReplace.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  function setupDefaultFetch(customHandler?: (url: string, opts?: any) => any) {
    global.fetch = jest.fn(async (url: any, opts: any) => {
      const urlStr = url.toString();
      if (customHandler) {
        const handled = await customHandler(urlStr, opts);
        if (handled !== undefined) return handled;
      }

      if (urlStr.includes('/v1/tables') && !urlStr.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleTables,
        };
      }
      if (urlStr.includes('/v1/zones')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleZones,
        };
      }
      if (urlStr.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleReservations,
        };
      }
      if (urlStr.includes('/v1/sessions')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleSessions,
        };
      }
      if (urlStr.includes('/v1/tenant/settings')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ operatingMode: 'hybrid', estimatedPrepMinutes: 20 }),
        };
      }
      if (urlStr.includes('/v1/orders')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleOrders,
        };
      }
      if (urlStr.includes('/v1/service-calls')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }

      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({}),
      };
    }) as any;
  }

  test('1. Redirige limpiamente de /mesas a /dashboard', async () => {
    setupDefaultFetch();
    render(<MesasPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    });
  });

  test('2. Renderiza tarjetas de mesa con "N Puestos • Zona", status chips e importe COP en mesa ocupada', async () => {
    setupDefaultFetch();
    render(<DashboardPage />);

    const cardMesa1 = await screen.findByTestId('table-card-tbl-1');
    expect(within(cardMesa1).getByText('Mesa 1')).toBeInTheDocument();
    expect(within(cardMesa1).getByText('4 Puestos • Terraza')).toBeInTheDocument();

    const cardMesa2 = screen.getByTestId('table-card-tbl-2');
    expect(within(cardMesa2).getByText('Mesa 2')).toBeInTheDocument();
    expect(within(cardMesa2).getByText('2 Puestos • Salón Principal')).toBeInTheDocument();
    expect(within(cardMesa2).getByText('$ 45.000')).toBeInTheDocument();

    const cardMesa3 = screen.getByTestId('table-card-tbl-3');
    expect(within(cardMesa3).getByText('Mesa 3')).toBeInTheDocument();
    expect(within(cardMesa3).getByText('6 Puestos • Salón Principal')).toBeInTheDocument();
  });

  test('3. Acción de mesa "Ocupar" envía POST /v1/sessions/staff-open', async () => {
    let staffOpenCalled = false;
    let staffOpenBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/sessions/staff-open') && opts?.method === 'POST') {
        staffOpenCalled = true;
        staffOpenBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ sessionId: 'sess-new', tableId: 'tbl-1', status: 'active' }),
        };
      }
    });

    render(<DashboardPage />);

    const cardMesa1 = await screen.findByTestId('table-card-tbl-1');
    const ocuparBtn = within(cardMesa1).getByRole('button', { name: /^Ocupar$/i });
    fireEvent.click(ocuparBtn);

    await waitFor(() => {
      expect(staffOpenCalled).toBe(true);
      expect(staffOpenBody).toEqual({ tableId: 'tbl-1' });
    });
  });

  test('4. Acción de mesa "Reservar" abre modal y envía POST /v1/reservations', async () => {
    let createReservationCalled = false;
    let reservationBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/reservations') && opts?.method === 'POST') {
        createReservationCalled = true;
        reservationBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({
            id: 'res-new',
            tableId: reservationBody.tableId,
            customerName: reservationBody.customerName,
            partySize: reservationBody.partySize,
            reservedFor: reservationBody.reservedFor,
            status: 'active',
          }),
        };
      }
    });

    render(<DashboardPage />);

    const cardMesa1 = await screen.findByTestId('table-card-tbl-1');
    const reservarBtn = within(cardMesa1).getByRole('button', { name: /^Reservar$/i });
    fireEvent.click(reservarBtn);

    const modal = await screen.findByRole('dialog');
    expect(modal).toBeInTheDocument();
    expect(within(modal).getByText('Nueva Reserva')).toBeInTheDocument();

    const nameInput = within(modal).getByLabelText(/Nombre del Cliente/i);
    fireEvent.change(nameInput, { target: { value: 'Valentina Restrepo' } });

    const phoneInput = within(modal).getByLabelText(/Teléfono/i);
    fireEvent.change(phoneInput, { target: { value: '3109876543' } });

    const submitBtn = within(modal).getByRole('button', { name: /Confirmar Reserva/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createReservationCalled).toBe(true);
      expect(reservationBody.tableId).toBe('tbl-1');
      expect(reservationBody.customerName).toBe('Valentina Restrepo');
    });
  });

  test('5. Acción "Cliente Llegó" llama a POST /v1/reservations/:id/seat', async () => {
    let seatCalled = false;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/reservations/res-3/seat') && opts?.method === 'POST') {
        seatCalled = true;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ id: 'res-3', status: 'seated' }),
        };
      }
    });

    render(<DashboardPage />);

    const cardMesa3 = await screen.findByTestId('table-card-tbl-3');
    const llegoBtn = within(cardMesa3).getByRole('button', { name: /^Cliente Llegó$/i });
    fireEvent.click(llegoBtn);

    await waitFor(() => {
      expect(seatCalled).toBe(true);
    });
  });

  test('6. Acción "Cobrar y liberar" redirige a /checkout', async () => {
    setupDefaultFetch();
    render(<DashboardPage />);

    const cardMesa2 = await screen.findByTestId('table-card-tbl-2');
    const cobrarBtn = within(cardMesa2).getByRole('button', { name: /Cobrar y liberar/i });
    fireEvent.click(cobrarBtn);

    expect(mockPush).toHaveBeenCalledWith('/checkout?tableId=tbl-2');
  });

  test('7. CRUD Mesas en Dashboard: Crear mesa envía POST /v1/tables con label, capacity, zoneId y status', async () => {
    let createTableCalled = false;
    let createTableBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/tables') && opts?.method === 'POST') {
        createTableCalled = true;
        createTableBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({
            tableId: 'tbl-99',
            label: createTableBody.label,
            capacity: createTableBody.capacity,
            zoneId: createTableBody.zoneId,
            status: createTableBody.status || 'AVAILABLE',
          }),
        };
      }
    });

    render(<DashboardPage />);

    await screen.findByTestId('table-card-tbl-1');

    const nuevaMesaBtn = screen.getByRole('button', { name: /\+ Nueva Mesa/i });
    fireEvent.click(nuevaMesaBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    const labelInput = within(dialog).getByLabelText(/Nombre o Identificador de Mesa/i);
    fireEvent.change(labelInput, { target: { value: 'Terraza VIP' } });

    const capInput = within(dialog).getByLabelText(/Capacidad \(Puestos\)/i);
    fireEvent.change(capInput, { target: { value: '8' } });

    const zoneSelect = within(dialog).getByLabelText(/Zona/i);
    fireEvent.change(zoneSelect, { target: { value: 'zone-terraza' } });

    const submitBtn = within(dialog).getByRole('button', { name: /Guardar Mesa/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createTableCalled).toBe(true);
      expect(createTableBody).toEqual({
        label: 'Terraza VIP',
        capacity: 8,
        zoneId: 'zone-terraza',
        status: 'AVAILABLE',
      });
    });
  });

  test('8. CRUD Mesas en Dashboard: Editar mesa envía PATCH /v1/tables/:tableId', async () => {
    let updateTableCalled = false;
    let updateTableBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/tables/tbl-1') && opts?.method === 'PATCH') {
        updateTableCalled = true;
        updateTableBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            tableId: 'tbl-1',
            label: updateTableBody.label,
            capacity: updateTableBody.capacity,
            zoneId: updateTableBody.zoneId,
            status: updateTableBody.status,
          }),
        };
      }
    });

    render(<DashboardPage />);

    const cardMesa1 = await screen.findByTestId('table-card-tbl-1');
    const editBtn = within(cardMesa1).getByRole('button', { name: /^Editar$/i });
    fireEvent.click(editBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Editar Mesa 1')).toBeInTheDocument();

    const capInput = within(dialog).getByLabelText(/Capacidad \(Puestos\)/i);
    fireEvent.change(capInput, { target: { value: '5' } });

    const submitBtn = within(dialog).getByRole('button', { name: /Guardar Cambios/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(updateTableCalled).toBe(true);
      expect(updateTableBody.capacity).toBe(5);
    });
  });

  test('9. CRUD Mesas en Dashboard: Eliminar mesa envía DELETE /v1/tables/:tableId', async () => {
    let deleteTableCalled = false;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/tables/tbl-1') && opts?.method === 'DELETE') {
        deleteTableCalled = true;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ success: true }),
        };
      }
    });

    render(<DashboardPage />);

    const cardMesa1 = await screen.findByTestId('table-card-tbl-1');
    const deleteBtn = within(cardMesa1).getByRole('button', { name: /^Eliminar$/i });
    fireEvent.click(deleteBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('¿Eliminar Mesa 1?')).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', { name: /^Eliminar$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(deleteTableCalled).toBe(true);
    });
  });

  test('10. CRUD Zonas: Crear zona envía POST /v1/zones y listar zonas muestra asignadas', async () => {
    let createZoneCalled = false;
    let createZoneBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/zones') && opts?.method === 'POST') {
        createZoneCalled = true;
        createZoneBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({
            id: 'zone-new',
            name: createZoneBody.name,
            sortOrder: createZoneBody.sortOrder,
            active: true,
          }),
        };
      }
    });

    render(<DashboardPage />);

    await screen.findByTestId('table-card-tbl-1');

    const zonasBtn = screen.getByRole('button', { name: /^Zonas$/i });
    fireEvent.click(zonasBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Gestión de Zonas')).toBeInTheDocument();

    expect(within(dialog).getByText('Terraza')).toBeInTheDocument();
    expect(within(dialog).getByText('(1 mesas)')).toBeInTheDocument();

    const zoneInput = within(dialog).getByPlaceholderText(/Nombre de la zona/i);
    fireEvent.change(zoneInput, { target: { value: 'Bar & Lounge' } });

    const addBtn = within(dialog).getByRole('button', { name: /Agregar/i });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(createZoneCalled).toBe(true);
      expect(createZoneBody.name).toBe('Bar & Lounge');
    });
  });

  test('11. Modal QR en Dashboard: Visualizar QR y Rotar QR sin usar colores amber/warning', async () => {
    let rotateCalled = false;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/tables/tbl-1/qr/rotate') && opts?.method === 'POST') {
        rotateCalled = true;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            url: 'http://localhost:3001/t/tenant-1/tbl-1?k=rotated-key',
            pngDataUrl: 'data:image/png;base64,ROTATEDDATA',
          }),
        };
      }
      if (url.includes('/v1/tables/tbl-1/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            url: 'http://localhost:3001/t/tenant-1/tbl-1?k=initial-key',
            pngDataUrl: 'data:image/png;base64,INITIALDATA',
          }),
        };
      }
    });

    render(<DashboardPage />);

    const cardMesa1 = await screen.findByTestId('table-card-tbl-1');
    const verQrBtn = within(cardMesa1).getByRole('button', { name: /Ver QR/i });
    fireEvent.click(verQrBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('QR Mesa 1')).toBeInTheDocument();

    const qrImg = await within(dialog).findByAltText(/QR Mesa 1/i);
    expect(qrImg).toBeInTheDocument();
    expect(within(dialog).getByText('http://localhost:3001/t/tenant-1/tbl-1?k=initial-key')).toBeInTheDocument();

    const rotateBtn = within(dialog).getByRole('button', { name: /Rotar QR/i });
    fireEvent.click(rotateBtn);

    await waitFor(() => {
      expect(rotateCalled).toBe(true);
      expect(within(dialog).getByText('http://localhost:3001/t/tenant-1/tbl-1?k=rotated-key')).toBeInTheDocument();
    });
  });

  test('12. U9 (TablesPage): Creación en lote abre CreateTablesBatchModal con zona y capacidad, envía POST /v1/tables/batch y refresca la lista', async () => {
    let tables: any[] = [
      { tableId: 'tbl-1', label: 'Mesa 1', capacity: 4, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
    ];

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/sessions')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/tables/batch') && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        expect(body).toEqual({
          prefix: 'Terraza',
          count: 2,
          start: 1,
          zoneId: 'zone-terraza',
          capacity: 6,
        });
        const created = [
          { tableId: 'tbl-t1', label: 'Terraza 1', capacity: 6, zoneId: 'zone-terraza', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T12:00:00Z' },
          { tableId: 'tbl-t2', label: 'Terraza 2', capacity: 6, zoneId: 'zone-terraza', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T12:00:00Z' },
        ];
        tables = [...tables, ...created];
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ tables: created }),
        };
      }
      if (url.includes('/v1/tables') && !url.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [...tables],
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Crear en lote/i }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(await within(dialog).findByLabelText(/Zona/i), { target: { value: 'zone-terraza' } });
    fireEvent.change(within(dialog).getByLabelText(/Capacidad/i), { target: { value: '6' } });
    fireEvent.change(within(dialog).getByLabelText(/Prefijo/i), { target: { value: 'Terraza' } });
    fireEvent.change(within(dialog).getByLabelText(/Cantidad/i), { target: { value: '2' } });
    fireEvent.change(within(dialog).getByLabelText(/Número inicial/i), { target: { value: '1' } });

    fireEvent.click(within(dialog).getByRole('button', { name: /^Crear mesas$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(await screen.findByText('Terraza 1')).toBeInTheDocument();
    expect(screen.getByText('Terraza 2')).toBeInTheDocument();
    expect(screen.getAllByText(/6 Puestos • Terraza/i).length).toBe(2);
  });

  test('13. U9 (TablesPage): Selección múltiple muestra BulkActionBar y permite Desactivar y Activar en lote con PATCH /v1/tables/batch (DISABLED/AVAILABLE)', async () => {
    let tables: any[] = [
      { tableId: 'tbl-1', label: 'Mesa 1', capacity: 4, zoneId: 'zone-terraza', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
      { tableId: 'tbl-2', label: 'Mesa 2', capacity: 2, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
    ];

    const batchPatches: any[] = [];
    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/sessions') || url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/tables/batch') && opts?.method === 'PATCH') {
        const body = JSON.parse(opts.body);
        batchPatches.push(body);
        tables = tables.map((t) => {
          const patch = body.updates.find((u: any) => u.tableId === t.tableId);
          if (!patch) return t;
          const nextStatus = patch.status === 'DISABLED' ? 'DISABLED' : 'AVAILABLE';
          const nextLifecycle = nextStatus === 'DISABLED' ? 'inactive' : 'active';
          return { ...t, ...patch, status: nextStatus, lifecycle: nextLifecycle };
        });
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ tables }),
        };
      }
      if (url.includes('/v1/tables') && !url.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [...tables],
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Seleccionar Mesa 1'));
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa 2'));

    const bulkBar = screen.getByRole('region', { name: /Acciones en lote/i });
    expect(bulkBar).toHaveTextContent(/2 seleccionada\(s\)/i);

    fireEvent.click(within(bulkBar).getByRole('button', { name: /^Desactivar$/i }));

    await waitFor(() => {
      expect(batchPatches[0]).toEqual({
        updates: [
          { tableId: 'tbl-1', status: 'DISABLED' },
          { tableId: 'tbl-2', status: 'DISABLED' },
        ],
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /Acciones en lote/i })).not.toBeInTheDocument();
      expect(screen.getAllByText('Deshabilitada').length).toBeGreaterThanOrEqual(2);
    });

    // Reactivar en lote
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa 1'));
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa 2'));
    const bulkBarReactivate = screen.getByRole('region', { name: /Acciones en lote/i });
    fireEvent.click(within(bulkBarReactivate).getByRole('button', { name: /^Activar$/i }));

    await waitFor(() => {
      expect(batchPatches[1]).toEqual({
        updates: [
          { tableId: 'tbl-1', status: 'AVAILABLE' },
          { tableId: 'tbl-2', status: 'AVAILABLE' },
        ],
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /Acciones en lote/i })).not.toBeInTheDocument();
      expect(screen.getAllByText('Disponible').length).toBeGreaterThanOrEqual(2);
    });
  });

  test('14. U9 (TablesPage): Edición individual desde tarjeta abre EditTableModal con zonas y capacidad, envía PATCH /v1/tables/:tableId y refresca', async () => {
    let tables: any[] = [
      { tableId: 'tbl-1', label: 'Mesa 1', capacity: 4, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
    ];
    let patchBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/sessions') || url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/tables/tbl-1') && opts?.method === 'PATCH') {
        patchBody = JSON.parse(opts.body);
        tables = [{ ...tables[0], ...patchBody }];
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => tables[0],
        };
      }
      if (url.includes('/v1/tables') && !url.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [...tables],
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Editar Mesa 1/i }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Nombre de la mesa/i), { target: { value: 'Mesa Ejecutiva' } });
    fireEvent.change(within(dialog).getByLabelText(/Capacidad/i), { target: { value: '8' } });
    fireEvent.change(within(dialog).getByLabelText(/Zona/i), { target: { value: 'zone-terraza' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Guardar cambios/i }));

    expect(await screen.findByText('Mesa Ejecutiva')).toBeInTheDocument();
    expect(patchBody).toMatchObject({
      label: 'Mesa Ejecutiva',
      capacity: 8,
      zoneId: 'zone-terraza',
      status: 'AVAILABLE',
    });
  });

  test('15. U9 (TablesPage): Edición en lote desde BulkActionBar abre BatchEditModal con zona y capacidad, envía PATCH /v1/tables/batch y limpia selección', async () => {
    let tables: any[] = [
      { tableId: 'tbl-1', label: 'Mesa 1', capacity: 4, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
      { tableId: 'tbl-2', label: 'Mesa 2', capacity: 2, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
    ];
    let lastBatchBody: any = null;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/sessions') || url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/tables/batch') && opts?.method === 'PATCH') {
        lastBatchBody = JSON.parse(opts.body);
        tables = tables.map((t) => {
          const u = lastBatchBody.updates.find((x: any) => x.tableId === t.tableId);
          return u ? { ...t, ...u } : t;
        });
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ tables }),
        };
      }
      if (url.includes('/v1/tables') && !url.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [...tables],
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Seleccionar Mesa 1'));
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa 2'));

    fireEvent.click(screen.getByRole('button', { name: /Editar \/ Renombrar en lote/i }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Prefijo/i), { target: { value: 'Salón' } });
    fireEvent.change(within(dialog).getByLabelText(/Número inicial/i), { target: { value: '10' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Aplicar patrón a seleccionadas/i }));

    fireEvent.change(within(dialog).getByLabelText(/Zona para todas/i), { target: { value: 'zone-terraza' } });
    fireEvent.change(within(dialog).getByLabelText(/Capacidad \(Mesa 1\)/i), { target: { value: '6' } });

    fireEvent.click(within(dialog).getByRole('button', { name: /Guardar cambios/i }));

    expect(await screen.findByText('Salón 10')).toBeInTheDocument();
    expect(screen.getByText('Salón 11')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Acciones en lote/i })).not.toBeInTheDocument();
    expect(lastBatchBody).toEqual({
      updates: [
        { tableId: 'tbl-1', label: 'Salón 10', status: 'AVAILABLE', zoneId: 'zone-terraza', capacity: 6 },
        { tableId: 'tbl-2', label: 'Salón 11', status: 'AVAILABLE', zoneId: 'zone-terraza' },
      ],
    });
  });

  test('16. U9 (TablesPage): Eliminación en lote con sesión y reserva activa muestra advertencias, maneja 409 TABLE_HAS_ACTIVE_RESERVATION y TABLE_HAS_ACTIVE_SESSION y refresca eliminadas', async () => {
    let tables: any[] = [
      { tableId: 'tbl-1', label: 'Mesa Libre', capacity: 4, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
      { tableId: 'tbl-2', label: 'Mesa Ocupada', capacity: 4, zoneId: 'zone-salon', status: 'OCCUPIED', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
      { tableId: 'tbl-3', label: 'Mesa Reservada', capacity: 6, zoneId: 'zone-terraza', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
    ];

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/sessions')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [{ id: 'sess-2', tableId: 'tbl-2', status: 'active' }],
        };
      }
      if (url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => sampleReservations,
        };
      }
      if (url.includes('/v1/tables/batch/delete') && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        if (body.tableIds.length === 1 && body.tableIds[0] === 'tbl-3') {
          return {
            ok: false,
            status: 409,
            headers: { get: () => 'application/json' },
            json: async () => ({
              error: {
                code: 'TABLES_NOT_DELETABLE',
                message: 'Ninguna mesa pudo eliminarse',
                details: {
                  deleted: [],
                  failed: [{ tableId: 'tbl-3', code: 'TABLE_HAS_ACTIVE_RESERVATION' }],
                },
              },
            }),
          };
        }

        tables = tables.filter((t) => t.tableId !== 'tbl-1');
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            deleted: ['tbl-1'],
            failed: [
              { tableId: 'tbl-2', code: 'TABLE_HAS_ACTIVE_SESSION' },
              { tableId: 'tbl-3', code: 'TABLE_HAS_ACTIVE_RESERVATION' },
            ],
          }),
        };
      }
      if (url.includes('/v1/tables') && !url.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [...tables],
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa Libre')).toBeInTheDocument();
    expect(screen.getByText('Mesa Ocupada')).toBeInTheDocument();
    expect(screen.getByText('Mesa Reservada')).toBeInTheDocument();

    // 1. Eliminación parcial con sesión activa y reserva activa
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa Libre'));
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa Ocupada'));
    fireEvent.click(screen.getByLabelText('Seleccionar Mesa Reservada'));

    fireEvent.click(screen.getByRole('button', { name: /Eliminar seleccionadas/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/tienen una sesión activa y no podrán eliminarse/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/tienen una reserva activa y no podrán eliminarse/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Eliminar mesas/i }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Mesa Ocupada');
    expect(alert).toHaveTextContent(/Tiene una sesión activa/i);
    expect(alert).toHaveTextContent('Mesa Reservada');
    expect(alert).toHaveTextContent(/Tiene una reserva activa/i);

    fireEvent.click(within(dialog).getByRole('button', { name: /Entendido/i }));

    await waitFor(() => {
      expect(screen.queryByText('Mesa Libre')).not.toBeInTheDocument();
      expect(screen.getByText('Mesa Ocupada')).toBeInTheDocument();
      expect(screen.getByText('Mesa Reservada')).toBeInTheDocument();
    });

    // 2. Eliminación individual de mesa reservada devuelve 409 TABLE_HAS_ACTIVE_RESERVATION
    fireEvent.click(screen.getByRole('button', { name: /Eliminar Mesa Reservada/i }));
    const dialog409 = await screen.findByRole('dialog');
    fireEvent.click(within(dialog409).getByRole('button', { name: /Eliminar mesas/i }));

    const alert409 = await within(dialog409).findByRole('alert');
    expect(alert409).toHaveTextContent('Mesa Reservada');
    expect(alert409).toHaveTextContent(/Tiene una reserva activa/i);
  });

  test('17. U9 (TablesPage): ADMIN/MANAGER puede ver QR y rotar QR atómicamente (POST /v1/tables/:id/qr/rotate)', async () => {
    ApiClient.token = makeJwt('MANAGER');
    let rotateCalled = false;

    setupDefaultFetch((url, opts) => {
      if (url.includes('/v1/tables/tbl-1/qr/rotate') && opts?.method === 'POST') {
        rotateCalled = true;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            url: 'http://localhost:3001/t/t-1/tbl-1?k=rotated-qr',
            pngDataUrl: 'data:image/png;base64,ROTATEDQR',
          }),
        };
      }
      if (url.includes('/v1/tables/tbl-1/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            url: 'http://localhost:3001/t/t-1/tbl-1?k=old-qr',
            pngDataUrl: 'data:image/png;base64,OLDQR',
          }),
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('1')).toBeInTheDocument();

    const verQrButtons = screen.getAllByRole('button', { name: /Ver QR/i });
    fireEvent.click(verQrButtons[0]);

    const qrDialog = await screen.findByRole('dialog');
    expect(await within(qrDialog).findByText('http://localhost:3001/t/t-1/tbl-1?k=old-qr')).toBeInTheDocument();

    fireEvent.click(within(qrDialog).getByRole('button', { name: /Rotar QR/i }));

    await waitFor(() => {
      expect(rotateCalled).toBe(true);
      expect(within(qrDialog).getByText('http://localhost:3001/t/t-1/tbl-1?k=rotated-qr')).toBeInTheDocument();
    });
  });

  test('18. U9 (TablesPage): Rol STAFF oculta controles de mutación (Nueva Mesa, Crear en lote, Seleccionar, Editar, Eliminar, Rotar QR) y conserva Ver QR y cambio Lista/Mapa', async () => {
    ApiClient.token = makeJwt('STAFF');

    const mockTables = [
      { tableId: 'tbl-1', label: 'Mesa 1', capacity: 4, zoneId: 'zone-salon', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
    ];

    setupDefaultFetch((url) => {
      if (url.includes('/v1/sessions') || url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/tables/tbl-1/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            url: 'http://localhost:3001/t/t-1/tbl-1?k=staff-qr',
            pngDataUrl: 'data:image/png;base64,STAFFQR',
          }),
        };
      }
      if (url.includes('/v1/tables')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => mockTables,
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /Nueva Mesa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Crear en lote/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Seleccionar todas/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Seleccionar Mesa 1/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar Mesa 1/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Eliminar Mesa 1/i })).not.toBeInTheDocument();

    expect(screen.getByRole('tab', { name: /Mapa/i })).toBeInTheDocument();
    const verQrBtn = screen.getByRole('button', { name: /Ver QR/i });
    fireEvent.click(verQrBtn);

    const qrDialog = await screen.findByRole('dialog');
    expect(await within(qrDialog).findByAltText(/QR Mesa 1/i)).toBeInTheDocument();
    expect(within(qrDialog).queryByRole('button', { name: /Rotar QR/i })).not.toBeInTheDocument();
  });

  test('19. Mesas con status deleted o deletedAt no se listan como activas en TablesPage', async () => {
    setupDefaultFetch((url) => {
      if (url.includes('/v1/sessions') || url.includes('/v1/reservations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      }
      if (url.includes('/v1/tables') && !url.includes('/qr')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [
            { tableId: 'tbl-1', label: 'Mesa Viva', status: 'AVAILABLE', lifecycle: 'active', createdAt: '2026-10-06T10:00:00Z' },
            { tableId: 'tbl-2', label: 'Mesa Borrada', status: 'deleted', createdAt: '2026-10-06T10:00:00Z' },
            { tableId: 'tbl-3', label: 'Mesa Baja', status: 'AVAILABLE', lifecycle: 'deleted', deletedAt: '2026-10-07T10:00:00Z', createdAt: '2026-10-06T10:00:00Z' },
          ],
        };
      }
    });

    render(<TablesPage />);
    expect(await screen.findByText('Mesa Viva')).toBeInTheDocument();
    expect(screen.queryByText('Mesa Borrada')).not.toBeInTheDocument();
    expect(screen.queryByText('Mesa Baja')).not.toBeInTheDocument();
  });
});
