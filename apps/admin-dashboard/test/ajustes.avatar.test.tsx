import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { AjustesView } from '../src/app/(panel)/ajustes/page';
import { ApiClient } from '../src/lib/api';
import * as teamApi from '../src/lib/api/team';
import * as settingsApi from '../src/lib/api/settings';
import * as menuApi from '../src/lib/api/menu';

jest.mock('../src/lib/api/team');
jest.mock('../src/lib/api/settings');

const mockedTeamApi = teamApi as jest.Mocked<typeof teamApi>;
const mockedSettingsApi = settingsApi as jest.Mocked<typeof settingsApi>;

const makeJwt = (role: string) => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'u-current', userId: 'u-current', tenantId: 't1', role })
  ).toString('base64');
  return `${header}.${payload}.signature`;
};

const team: Array<teamApi.TeamMemberDTO & { avatarUrl?: string | null }> = [
  {
    id: 'u-1',
    tenantId: 't1',
    email: 'carlos@resto.com',
    displayName: 'Carlos Mesero',
    role: 'WAITER',
    status: 'ACTIVE',
    avatarUrl: '/v1/uploads/carlos.jpg',
  },
  {
    id: 'u-2',
    tenantId: 't1',
    email: 'laura@resto.com',
    displayName: 'Laura Caja',
    role: 'CASHIER',
    status: 'ACTIVE',
  },
];

async function renderEquipoTab() {
  render(<AjustesView />);
  const equipoTab = await screen.findByRole('tab', { name: /Equipo/i });
  fireEvent.click(equipoTab);
  await waitFor(() => expect(screen.getByText('Carlos Mesero')).toBeInTheDocument());
}

describe('Foto de perfil del equipo en /ajustes', () => {
  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    ApiClient.token = makeJwt('ADMIN');
    mockedTeamApi.listTeam.mockResolvedValue({ status: 200, data: team });
    mockedTeamApi.updateTeamMember.mockResolvedValue({ status: 200, data: {} as any });
    mockedSettingsApi.fetchTenantSettings.mockResolvedValue({
      operatingMode: 'hybrid',
      estimatedPrepMinutes: 18,
      invoiceMode: 'simple',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test('cada fila muestra la foto o, sin foto, las iniciales', async () => {
    await renderEquipoTab();
    const carlos = screen.getByTestId('team-row-u-1');
    expect(within(carlos).getByRole('img', { name: 'Carlos Mesero' })).toHaveAttribute(
      'src',
      expect.stringContaining('carlos.jpg')
    );
    const laura = screen.getByTestId('team-row-u-2');
    expect(within(laura).getByText('LC')).toBeInTheDocument();
  });

  test('el admin sube una foto para un empleado: sube el archivo y guarda avatarUrl', async () => {
    const upload = jest
      .spyOn(menuApi, 'uploadProductImage')
      .mockResolvedValue({ url: '/v1/uploads/nueva.png' });
    await renderEquipoTab();

    fireEvent.click(within(screen.getByTestId('team-row-u-2')).getByRole('button', { name: 'Foto' }));
    const dialog = await screen.findByRole('dialog', { name: /Foto de Laura Caja/i });

    const file = new File(['x'], 'laura.png', { type: 'image/png' });
    fireEvent.change(within(dialog).getByLabelText(/Archivo de foto/i), { target: { files: [file] } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Guardar foto/i }));

    await waitFor(() => expect(upload).toHaveBeenCalledWith(file));
    await waitFor(() =>
      expect(mockedTeamApi.updateTeamMember).toHaveBeenCalledWith('u-2', {
        avatarUrl: '/v1/uploads/nueva.png',
      })
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('se puede quitar la foto de quien la tiene', async () => {
    await renderEquipoTab();
    fireEvent.click(within(screen.getByTestId('team-row-u-1')).getByRole('button', { name: 'Foto' }));
    const dialog = await screen.findByRole('dialog', { name: /Foto de Carlos Mesero/i });
    fireEvent.click(within(dialog).getByRole('button', { name: /Quitar foto/i }));
    await waitFor(() =>
      expect(mockedTeamApi.updateTeamMember).toHaveBeenCalledWith('u-1', { avatarUrl: null })
    );
  });

  test('sin archivo no se puede guardar', async () => {
    await renderEquipoTab();
    fireEvent.click(within(screen.getByTestId('team-row-u-2')).getByRole('button', { name: 'Foto' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /Guardar foto/i })).toBeDisabled();
  });

  test('con rol MANAGER las fotos se muestran pero el botón Foto no aparece', async () => {
    ApiClient.token = makeJwt('MANAGER');
    await renderEquipoTab();
    const carlos = screen.getByTestId('team-row-u-1');
    expect(within(carlos).getByRole('img', { name: 'Carlos Mesero' })).toHaveAttribute(
      'src',
      expect.stringContaining('carlos.jpg')
    );
    const laura = screen.getByTestId('team-row-u-2');
    expect(within(laura).getByText('LC')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Foto' })).not.toBeInTheDocument();
  });
});
