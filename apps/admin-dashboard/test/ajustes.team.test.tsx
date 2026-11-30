import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { FeatureFlagProviderRoot } from '@packages/ui-components';
import AjustesPage, { AjustesView } from '../src/app/(panel)/ajustes/page';
import { ApiClient } from '../src/lib/api';
import * as teamApi from '../src/lib/api/team';
import * as settingsApi from '../src/lib/api/settings';

jest.mock('../src/lib/api/team');
jest.mock('../src/lib/api/settings');

const mockedTeamApi = teamApi as jest.Mocked<typeof teamApi>;
const mockedSettingsApi = settingsApi as jest.Mocked<typeof settingsApi>;

describe('U8: Ajustes - Equipo (7 roles), Facturación, Ajustes del local y Mi contraseña', () => {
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
    {
      id: 'u-monitor',
      tenantId: 't1',
      email: 'cocina@resto.com',
      displayName: 'Monitor Cocina',
      role: 'MONITOR',
      monitorKind: 'kitchen',
      status: 'ACTIVE',
    },
    {
      id: 'u-disabled',
      tenantId: 't1',
      email: 'disabled@resto.com',
      displayName: 'Ex Caja',
      role: 'CASHIER',
      status: 'DISABLED',
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    ApiClient.token = makeJwt('ADMIN', 'u-admin');

    mockedTeamApi.listTeam.mockResolvedValue({ status: 200, data: mockTeam });
    mockedTeamApi.createTeamMember.mockResolvedValue({ status: 201, data: {} as any });
    mockedTeamApi.updateTeamMember.mockResolvedValue({ status: 200, data: {} as any });
    mockedTeamApi.setTeamMemberActive.mockResolvedValue({ status: 200, data: {} as any });
    mockedTeamApi.resetTeamMemberPassword.mockResolvedValue({
      status: 200,
      data: { password: 'TempPass123!' },
    });
    mockedTeamApi.changePassword.mockResolvedValue({ status: 200, data: {} });

    mockedSettingsApi.fetchTenantSettings.mockResolvedValue({
      operatingMode: 'hybrid',
      estimatedPrepMinutes: 18,
      invoiceMode: 'simple',
    });
    mockedSettingsApi.updateTenantSettings.mockResolvedValue({
      operatingMode: 'hybrid',
      estimatedPrepMinutes: 18,
      invoiceMode: 'dian',
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Sin FeatureGuard multi-language', () => {
    test('1. /ajustes se renderiza directamente aunque multi-language y table-qr estén apagados', async () => {
      const mockProvider = {
        isEnabled: () => false,
        subscribe: () => () => {},
      };
      render(
        <FeatureFlagProviderRoot provider={mockProvider as any}>
          <AjustesPage />
        </FeatureFlagProviderRoot>
      );

      expect(screen.queryByTestId('proximamente')).not.toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByText('Gestión de Equipo')).toBeInTheDocument();
      });
    });
  });

  describe('ADMIN: Gestión completa de Equipo (Q6)', () => {
    test('2. Lista miembros con nombre, email, rol, monitorKind y StatusChip', async () => {
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Admin Boss')).toBeInTheDocument();
        expect(screen.getByText('Mesero Pedro')).toBeInTheDocument();
        expect(screen.getByText('Monitor Cocina')).toBeInTheDocument();
        expect(screen.getByText('Ex Caja')).toBeInTheDocument();
      });

      expect(screen.getByText('Cocina')).toBeInTheDocument();
      expect(screen.getAllByText('Activo')).toHaveLength(3);
      expect(screen.getByText('Desactivado')).toBeInTheDocument();

      // Verifica las 4 pestañas de ADMIN
      expect(screen.getByRole('tab', { name: /Equipo/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Facturación/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Ajustes del local/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Mi contraseña/i })).toBeInTheDocument();
    });

    test('3. Modal crear: excluye ADMIN y STAFF, valida password >= 8 y soporta monitorKind para MONITOR', async () => {
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Admin Boss')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('add-member-button'));
      expect(screen.getByText('Agregar nuevo miembro')).toBeInTheDocument();

      // Q5/Q6: el selector solo ofrece MANAGER, WAITER, CASHIER y MONITOR (ni ADMIN ni STAFF)
      const roleSelect = screen.getByTestId('create-role-select') as HTMLSelectElement;
      const optionValues = Array.from(roleSelect.options).map((o) => o.value);
      expect(optionValues).toEqual(
        expect.arrayContaining(['WAITER', 'CASHIER', 'MONITOR', 'MANAGER'])
      );
      expect(optionValues).not.toContain('ADMIN');
      expect(optionValues).not.toContain('STAFF');

      // Monitor kind oculto inicialmente para WAITER
      expect(screen.queryByTestId('create-monitor-kind-select')).not.toBeInTheDocument();

      // Seleccionar MONITOR muestra selector kitchen/bar
      fireEvent.change(roleSelect, { target: { value: 'MONITOR' } });
      const monitorSelect = screen.getByTestId('create-monitor-kind-select') as HTMLSelectElement;
      expect(Array.from(monitorSelect.options).map((o) => o.value)).toEqual(['kitchen', 'bar']);
      fireEvent.change(monitorSelect, { target: { value: 'bar' } });

      fireEvent.change(screen.getByLabelText(/Email/i), {
        target: { value: 'nuevo-bar@resto.com' },
      });
      fireEvent.change(screen.getByLabelText(/Nombre completo/i), {
        target: { value: 'Monitor Bar' },
      });

      // Contraseña < 8 caracteres debe fallar en cliente
      fireEvent.change(screen.getByLabelText(/Contraseña inicial/i), {
        target: { value: '1234567' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Crear miembro/i }));

      expect(
        screen.getByText(/La contraseña debe tener al menos 8 caracteres/i)
      ).toBeInTheDocument();
      expect(mockedTeamApi.createTeamMember).not.toHaveBeenCalled();

      // Contraseña válida >= 8 caracteres crea el miembro
      fireEvent.change(screen.getByLabelText(/Contraseña inicial/i), {
        target: { value: 'claveSegura123' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Crear miembro/i }));

      await waitFor(() => {
        expect(mockedTeamApi.createTeamMember).toHaveBeenCalledWith({
          email: 'nuevo-bar@resto.com',
          displayName: 'Monitor Bar',
          role: 'MONITOR',
          monitorKind: 'bar',
          password: 'claveSegura123',
        });
      });
    });

    test('4. Modal editar: actualiza nombre/rol/monitorKind, excluye ADMIN y evita cambiar rol propio', async () => {
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Mesero Pedro')).toBeInTheDocument();
      });

      // Editar otro miembro
      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Editar/i }));

      const editRoleSelect = screen.getByTestId('edit-role-select') as HTMLSelectElement;
      const editOptions = Array.from(editRoleSelect.options).map((o) => o.value);
      expect(editOptions).not.toContain('ADMIN');

      fireEvent.change(screen.getByTestId('edit-name-input'), {
        target: { value: 'Pedro Cocina' },
      });
      fireEvent.change(editRoleSelect, { target: { value: 'MONITOR' } });
      fireEvent.change(screen.getByTestId('edit-monitor-kind-select'), {
        target: { value: 'bar' },
      });

      fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

      await waitFor(() => {
        expect(mockedTeamApi.updateTeamMember).toHaveBeenCalledWith('u-waiter', {
          displayName: 'Pedro Cocina',
          role: 'MONITOR',
          monitorKind: 'bar',
        });
      });

      // Propio ADMIN: no tiene Desactivar/Clave y al editar el rol es de solo lectura
      const selfRow = screen.getByTestId('team-row-u-admin');
      expect(within(selfRow).queryByRole('button', { name: /Desactivar/i })).not.toBeInTheDocument();
      expect(within(selfRow).queryByRole('button', { name: /Clave/i })).not.toBeInTheDocument();

      fireEvent.click(within(selfRow).getByRole('button', { name: /Editar/i }));
      expect(screen.getByTestId('edit-role-readonly')).toHaveTextContent(
        /No puedes cambiar tu propio rol/i
      );
      expect(screen.queryByTestId('edit-role-select')).not.toBeInTheDocument();

      fireEvent.change(screen.getByTestId('edit-name-input'), {
        target: { value: 'Admin Principal' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

      await waitFor(() => {
        expect(mockedTeamApi.updateTeamMember).toHaveBeenCalledWith('u-admin', {
          displayName: 'Admin Principal',
        });
      });
    });

    test('5. Desactivar y reactivar usuarios con ModalConfirm', async () => {
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Mesero Pedro')).toBeInTheDocument();
      });

      // Desactivar u-waiter
      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Desactivar/i }));
      expect(screen.getByText('¿Desactivar usuario?')).toBeInTheDocument();

      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: /^Desactivar$/i }));

      await waitFor(() => {
        expect(mockedTeamApi.setTeamMemberActive).toHaveBeenCalledWith('u-waiter', false);
      });

      // Reactivar u-disabled
      const disabledRow = screen.getByTestId('team-row-u-disabled');
      fireEvent.click(within(disabledRow).getByRole('button', { name: /Activar/i }));
      expect(screen.getByText('¿Reactivar usuario?')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Reactivar$/i }));

      await waitFor(() => {
        expect(mockedTeamApi.setTeamMemberActive).toHaveBeenCalledWith('u-disabled', true);
      });
    });

    test('6. Restablecer contraseña abre modal y llama resetTeamMemberPassword', async () => {
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Mesero Pedro')).toBeInTheDocument();
      });

      const waiterRow = screen.getByTestId('team-row-u-waiter');
      fireEvent.click(within(waiterRow).getByRole('button', { name: /Clave/i }));

      expect(screen.getByText('Restablecer contraseña')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Restablecer$/i }));

      await waitFor(() => {
        expect(mockedTeamApi.resetTeamMemberPassword).toHaveBeenCalledWith(
          'u-waiter',
          expect.any(String)
        );
      });
    });

    test('7. Pestañas Facturación (DIAN) y Ajustes del local llaman updateTenantSettings', async () => {
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Admin Boss')).toBeInTheDocument();
      });

      // Pestaña Facturación
      fireEvent.click(screen.getByRole('tab', { name: /Facturación/i }));
      expect(screen.getByText('Facturación Electrónica')).toBeInTheDocument();
      expect(screen.getByText('Simple (sin DIAN)')).toBeInTheDocument();
      expect(screen.getByText('DIAN via Moca')).toBeInTheDocument();

      const dianLabel = screen.getByTestId('invoice-mode-dian');
      const dianRadio = dianLabel.querySelector('input[type="radio"]') as HTMLInputElement;
      fireEvent.click(dianRadio);

      await waitFor(() => {
        expect(mockedSettingsApi.updateTenantSettings).toHaveBeenCalledWith({
          invoiceMode: 'dian',
        });
      });

      // Pestaña Ajustes del local
      fireEvent.click(screen.getByRole('tab', { name: /Ajustes del local/i }));
      fireEvent.change(screen.getByLabelText(/Modo de operación/i), {
        target: { value: 'waiter_only' },
      });
      fireEvent.change(screen.getByLabelText(/Tiempo límite estimado de cocina/i), {
        target: { value: '25' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Guardar ajustes/i }));

      await waitFor(() => {
        expect(mockedSettingsApi.updateTenantSettings).toHaveBeenCalledWith({
          operatingMode: 'waiter_only',
          estimatedPrepMinutes: 25,
        });
      });
    });
  });

  describe('MANAGER y STAFF: Permisos por rol y Mi contraseña', () => {
    test('8. MANAGER ve Equipo en modo solo lectura (sin crear/editar/desactivar/clave), Facturación, Ajustes del local y Mi contraseña', async () => {
      ApiClient.token = makeJwt('MANAGER', 'u-manager');
      render(<AjustesView />);

      await waitFor(() => {
        expect(screen.getByText('Mesero Pedro')).toBeInTheDocument();
      });

      expect(screen.getByRole('tab', { name: /Equipo/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Facturación/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Ajustes del local/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Mi contraseña/i })).toBeInTheDocument();

      // Solo lectura: sin botones de gestión
      expect(screen.queryByTestId('add-member-button')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Desactivar/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Activar/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Clave/i })).not.toBeInTheDocument();
    });

    test('9. STAFF ve únicamente la pestaña Mi contraseña y no consulta el equipo', async () => {
      ApiClient.token = makeJwt('STAFF', 'u-staff');
      render(<AjustesView />);

      expect(mockedTeamApi.listTeam).not.toHaveBeenCalled();
      expect(screen.queryByRole('tab', { name: /Equipo/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: /Facturación/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: /Ajustes del local/i })).not.toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Mi contraseña/i })).toBeInTheDocument();
      expect(screen.getByText('Cambiar mi Contraseña')).toBeInTheDocument();
    });

    test('10. Flujo Cambiar mi contraseña: valida coincidencia y llama changePassword', async () => {
      ApiClient.token = makeJwt('STAFF', 'u-staff');
      render(<AjustesView />);

      fireEvent.change(screen.getByLabelText(/Contraseña actual/i), {
        target: { value: 'claveactual123' },
      });
      fireEvent.change(screen.getByLabelText(/Nueva contraseña \(mínimo 8 caracteres\)/i), {
        target: { value: 'nuevaclave123' },
      });
      fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/i), {
        target: { value: 'otra-diferente' },
      });

      fireEvent.click(screen.getByRole('button', { name: /Actualizar contraseña/i }));

      expect(screen.getByText(/Las nuevas contraseñas no coinciden/i)).toBeInTheDocument();
      expect(mockedTeamApi.changePassword).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/i), {
        target: { value: 'nuevaclave123' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Actualizar contraseña/i }));

      await waitFor(() => {
        expect(mockedTeamApi.changePassword).toHaveBeenCalledWith({
          currentPassword: 'claveactual123',
          newPassword: 'nuevaclave123',
        });
      });
    });
  });
});
