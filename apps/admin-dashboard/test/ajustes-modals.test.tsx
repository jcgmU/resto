import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { AjustesView } from '../src/app/(panel)/ajustes/page';
import { ApiClient } from '../src/lib/api';
import * as teamApi from '../src/lib/api/team';
import * as settingsApi from '../src/lib/api/settings';

jest.mock('../src/lib/api/team');
jest.mock('../src/lib/api/settings');

const mockedTeamApi = teamApi as jest.Mocked<typeof teamApi>;
const mockedSettingsApi = settingsApi as jest.Mocked<typeof settingsApi>;

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Test D: Modales de Ajustes (Agregar, Editar, Restablecer contraseña)', () => {
  const makeJwt = (role: string, userId = 'u-admin') => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
    const payload = Buffer.from(
      JSON.stringify({ sub: userId, userId, tenantId: 't1', role })
    ).toString('base64');
    return `${header}.${payload}.signature`;
  };

  const mockTeam: teamApi.TeamMemberDTO[] = [
    {
      id: 'u-admin',
      tenantId: 't1',
      email: 'admin@resto.com',
      displayName: 'Admin Boss',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    {
      id: 'u-waiter',
      tenantId: 't1',
      email: 'mesero@resto.com',
      displayName: 'Mesero Pedro',
      role: 'WAITER',
      status: 'ACTIVE',
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    ApiClient.token = makeJwt('ADMIN', 'u-admin');

    mockedTeamApi.listTeam.mockResolvedValue({ status: 200, data: mockTeam });
    mockedTeamApi.createTeamMember.mockResolvedValue({ status: 201, data: {} as any });
    mockedTeamApi.updateTeamMember.mockResolvedValue({ status: 200, data: {} as any });
    mockedTeamApi.resetTeamMemberPassword.mockResolvedValue({
      status: 200,
      data: { password: 'TempPass123!' },
    });

    mockedSettingsApi.fetchTenantSettings.mockResolvedValue({
      operatingMode: 'hybrid',
      estimatedPrepMinutes: 18,
      invoiceMode: 'simple',
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  async function renderAjustesReady() {
    render(<AjustesView />);
    await waitFor(() => {
      expect(screen.getByText('Mesero Pedro')).toBeInTheDocument();
    });
  }

  describe('Modal Agregar nuevo miembro', () => {
    test('Escape cierra el modal y devuelve el foco al botón que lo abrió', async () => {
      await renderAjustesReady();

      const trigger = screen.getByTestId('add-member-button');
      trigger.focus();
      fireEvent.click(trigger);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Agregar nuevo miembro')).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(document.activeElement).toBe(trigger);
    });

    test('Click fuera (backdrop) NO cierra el modal', async () => {
      await renderAjustesReady();

      fireEvent.click(screen.getByTestId('add-member-button'));
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      const backdrop = screen.getByTestId('modal-backdrop');
      fireEvent.click(backdrop);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    test('Mientras envía, Escape NO cierra el modal', async () => {
      const deferred = createDeferred<{ status: number; data: any }>();
      mockedTeamApi.createTeamMember.mockReturnValue(deferred.promise);

      await renderAjustesReady();

      fireEvent.click(screen.getByTestId('add-member-button'));
      fireEvent.change(screen.getByLabelText(/Email/i), {
        target: { value: 'nuevo@resto.com' },
      });
      fireEvent.change(screen.getByLabelText(/Nombre completo/i), {
        target: { value: 'Nuevo Mesero' },
      });
      fireEvent.change(screen.getByLabelText(/Contraseña inicial/i), {
        target: { value: 'claveSegura123' },
      });

      fireEvent.click(screen.getByRole('button', { name: /Crear miembro/i }));

      await waitFor(() => {
        expect(mockedTeamApi.createTeamMember).toHaveBeenCalledTimes(1);
      });

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      await act(async () => {
        deferred.resolve({ status: 201, data: {} });
        await deferred.promise;
      });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });

  describe('Modal Editar miembro', () => {
    test('Escape cierra el modal y devuelve el foco al botón que lo abrió', async () => {
      await renderAjustesReady();

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      const trigger = within(waiterRow).getByRole('button', { name: /Editar/i });
      trigger.focus();
      fireEvent.click(trigger);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Editar miembro')).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(document.activeElement).toBe(trigger);
    });

    test('Click fuera (backdrop) NO cierra el modal', async () => {
      await renderAjustesReady();

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Editar/i }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      const backdrop = screen.getByTestId('modal-backdrop');
      fireEvent.click(backdrop);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    test('Mientras envía, Escape NO cierra el modal', async () => {
      const deferred = createDeferred<{ status: number; data: any }>();
      mockedTeamApi.updateTeamMember.mockReturnValue(deferred.promise);

      await renderAjustesReady();

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Editar/i }));

      fireEvent.change(screen.getByTestId('edit-name-input'), {
        target: { value: 'Pedro Editado' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

      await waitFor(() => {
        expect(mockedTeamApi.updateTeamMember).toHaveBeenCalledTimes(1);
      });

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      await act(async () => {
        deferred.resolve({ status: 200, data: {} });
        await deferred.promise;
      });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });

  describe('Modal Restablecer contraseña', () => {
    test('Escape cierra el modal y devuelve el foco al botón que lo abrió', async () => {
      await renderAjustesReady();

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      const trigger = within(waiterRow).getByRole('button', { name: /Clave/i });
      trigger.focus();
      fireEvent.click(trigger);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Restablecer contraseña')).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(document.activeElement).toBe(trigger);
    });

    test('Click fuera (backdrop) NO cierra el modal', async () => {
      await renderAjustesReady();

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Clave/i }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      const backdrop = screen.getByTestId('modal-backdrop');
      fireEvent.click(backdrop);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    test('Mientras envía, Escape NO cierra el modal', async () => {
      const deferred = createDeferred<{ status: number; data: { password: string } }>();
      mockedTeamApi.resetTeamMemberPassword.mockReturnValue(deferred.promise);

      await renderAjustesReady();

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Clave/i }));

      fireEvent.click(screen.getByRole('button', { name: /^Restablecer$/i }));

      await waitFor(() => {
        expect(mockedTeamApi.resetTeamMemberPassword).toHaveBeenCalledTimes(1);
      });

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      await act(async () => {
        deferred.resolve({ status: 200, data: { password: 'TempPass123!' } });
        await deferred.promise;
      });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });
});
