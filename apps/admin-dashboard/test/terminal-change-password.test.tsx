import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import TerminalShell from '../src/app/(terminal)/TerminalShell';
import { ApiClient } from '../src/lib/api';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };
let mockPathname = '/terminal-mesero';

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPathname,
}));

function makeJwt(role: string, userId = 'u-1'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      userId,
      tenantId: 't-1',
      role,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url');
  return `${header}.${payload}.signature`;
}

function makeJsonResponse(status: number, body: unknown) {
  const ok = status >= 200 && status < 300;
  const res = {
    ok,
    status,
    headers: { get: (h: string) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone: () => res,
  };
  return res as unknown as Response;
}

describe('U3: Cambio de contraseña desde TerminalShell (Test C)', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    mockPush.mockClear();
    mockReplace.mockClear();
    mockPathname = '/terminal-mesero';

    fetchMock = jest.fn(async () => makeJsonResponse(200, { message: 'ok' }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  function setupSession(role: 'WAITER' | 'CASHIER' | 'MONITOR', pathname: string) {
    mockPathname = pathname;
    const token = makeJwt(role);
    ApiClient.token = token;
    ApiClient.refreshToken = 'valid-refresh-token';
    localStorage.setItem(
      'resto_user',
      JSON.stringify({
        displayName: `Usuario ${role}`,
        ...(role === 'MONITOR' ? { monitorKind: 'kitchen' } : {}),
      }),
    );
    return token;
  }

  function fillPasswordForm(currentPwd: string, newPwd: string, confirmPwd: string) {
    const dialog = screen.getByRole('dialog');
    const currentInput = within(dialog).getByLabelText(/contraseña actual/i);
    const newInput = within(dialog).getByLabelText(/^nueva contraseña/i);
    const confirmInput = within(dialog).getByLabelText(/confirmar nueva contraseña/i);

    fireEvent.change(currentInput, { target: { value: currentPwd } });
    fireEvent.change(newInput, { target: { value: newPwd } });
    fireEvent.change(confirmInput, { target: { value: confirmPwd } });
  }

  test.each([
    ['WAITER', '/terminal-mesero'],
    ['CASHIER', '/terminal-caja'],
    ['MONITOR', '/monitor'],
  ] as const)(
    'rol %s en %s muestra botón "Cambiar contraseña" junto a logout, abre diálogo y envía POST /v1/auth/change-password',
    async (role, pathname) => {
      setupSession(role, pathname);

      render(
        <TerminalShell>
          <div>Contenido terminal</div>
        </TerminalShell>,
      );

      expect(await screen.findByText('Contenido terminal')).toBeInTheDocument();

      const logoutBtn = screen.getByTestId('terminal-logout-btn');
      const changePwdBtn = screen.getByRole('button', { name: /cambiar contraseña/i });
      expect(changePwdBtn).toBeInTheDocument();
      expect(logoutBtn.parentElement).toContainElement(changePwdBtn);

      fireEvent.click(changePwdBtn);

      const dialog = screen.getByRole('dialog');
      expect(dialog).toBeInTheDocument();

      const currentInput = within(dialog).getByLabelText(/contraseña actual/i);
      const newInput = within(dialog).getByLabelText(/^nueva contraseña/i);
      const confirmInput = within(dialog).getByLabelText(/confirmar nueva contraseña/i);
      expect(currentInput).toHaveAttribute('autocomplete', 'current-password');
      expect(newInput).toHaveAttribute('autocomplete', 'new-password');
      expect(confirmInput).toHaveAttribute('autocomplete', 'new-password');

      fillPasswordForm('Actual123!', 'NuevaClave99!', 'NuevaClave99!');
      fireEvent.click(within(dialog).getByRole('button', { name: /actualizar contraseña/i }));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining('/v1/auth/change-password'),
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              currentPassword: 'Actual123!',
              newPassword: 'NuevaClave99!',
            }),
          }),
        );
      });

      expect(
        await within(dialog).findByText('Contraseña actualizada. Vuelve a entrar con la nueva.'),
      ).toBeInTheDocument();
    },
  );

  test('con contraseña actual incorrecta (401 INVALID_CREDENTIALS) muestra error con role="alert", mantiene diálogo abierto y sesión activa', async () => {
    const token = setupSession('WAITER', '/terminal-mesero');

    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/v1/auth/change-password')) {
        return makeJsonResponse(401, {
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Contraseña actual incorrecta',
          },
        });
      }
      return makeJsonResponse(200, {});
    });

    render(
      <TerminalShell>
        <div>Contenido mesero</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido mesero');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));

    fillPasswordForm('WrongPass1!', 'NuevaClave99!', 'NuevaClave99!');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /actualizar contraseña/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Contraseña actual incorrecta');

    // Diálogo permanece abierto y usuario sigue logueado sin refresh ni redirect
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(ApiClient.token).toBe(token);
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/v1/auth/refresh'),
      expect.anything(),
    );
  });

  test('valida campos requeridos, longitud mínima de 8 caracteres y coincidencia igual que Ajustes', async () => {
    setupSession('CASHIER', '/terminal-caja');

    render(
      <TerminalShell>
        <div>Contenido caja</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido caja');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));
    const dialog = screen.getByRole('dialog');
    const submitBtn = within(dialog).getByRole('button', { name: /actualizar contraseña/i });

    // Campos vacíos
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresa la contraseña actual y la nueva');
    expect(fetchMock).not.toHaveBeenCalled();

    // Nueva contraseña menor a 8 caracteres
    fillPasswordForm('Actual123!', 'corta', 'corta');
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'La nueva contraseña debe tener al menos 8 caracteres',
    );
    expect(fetchMock).not.toHaveBeenCalled();

    // No coinciden
    fillPasswordForm('Actual123!', 'NuevaClave99!', 'OtraClave99!');
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('Las nuevas contraseñas no coinciden');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('tras éxito muestra mensaje y botón "Entrar de nuevo" que cierra sesión y redirige a /login', async () => {
    setupSession('WAITER', '/terminal-mesero');

    render(
      <TerminalShell>
        <div>Contenido mesero</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido mesero');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));
    fillPasswordForm('Actual123!', 'NuevaClave99!', 'NuevaClave99!');
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /actualizar contraseña/i }),
    );

    expect(
      await screen.findByText('Contraseña actualizada. Vuelve a entrar con la nueva.'),
    ).toBeInTheDocument();

    const reenterBtn = screen.getByRole('button', { name: 'Entrar de nuevo' });
    fireEvent.click(reenterBtn);

    expect(ApiClient.token).toBeNull();
    expect(localStorage.getItem('resto_access_token')).toBeNull();
    expect(localStorage.getItem('resto_refresh_token')).toBeNull();
    expect(localStorage.getItem('resto_user')).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  test('en estado de éxito, presionar Escape cierra sesión y redirige a /login igual que "Entrar de nuevo"', async () => {
    setupSession('MONITOR', '/monitor');

    render(
      <TerminalShell>
        <div>Contenido monitor</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido monitor');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));
    fillPasswordForm('Actual123!', 'NuevaClave99!', 'NuevaClave99!');
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /actualizar contraseña/i }),
    );

    expect(
      await screen.findByText('Contraseña actualizada. Vuelve a entrar con la nueva.'),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(ApiClient.token).toBeNull();
    expect(localStorage.getItem('resto_access_token')).toBeNull();
    expect(localStorage.getItem('resto_refresh_token')).toBeNull();
    expect(localStorage.getItem('resto_user')).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  test('mientras envía no se puede cerrar (Escape ni Cancelar) ni enviar una segunda vez', async () => {
    setupSession('WAITER', '/terminal-mesero');

    let resolveRequest!: (value: Response) => void;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
    );

    render(
      <TerminalShell>
        <div>Contenido mesero</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido mesero');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));
    fillPasswordForm('Actual123!', 'NuevaClave99!', 'NuevaClave99!');

    const dialog = screen.getByRole('dialog');
    const form = dialog.querySelector('form')!;
    const submitBtn = within(dialog).getByRole('button', { name: /actualizar contraseña/i });

    fireEvent.click(submitBtn);
    // Segundo intento de envío (click + submit directo en form)
    fireEvent.click(submitBtn);
    fireEvent.submit(form);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Intentar cerrar con Escape y botón Cancelar mientras está enviando
    fireEvent.keyDown(document, { key: 'Escape' });
    const cancelBtn = within(dialog).getByRole('button', { name: /cancelar/i });
    fireEvent.click(cancelBtn);

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Resolver la petición para limpiar
    resolveRequest(makeJsonResponse(200, { message: 'ok' }));
    expect(
      await screen.findByText('Contraseña actualizada. Vuelve a entrar con la nueva.'),
    ).toBeInTheDocument();
  });

  test('limpia los campos al cerrar y reabrir el modal y no cierra al hacer clic en el backdrop (dismissOnOutside=false)', async () => {
    setupSession('CASHIER', '/terminal-caja');

    render(
      <TerminalShell>
        <div>Contenido caja</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido caja');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));

    fillPasswordForm('Secreta123!', 'NuevaClave99!', 'NuevaClave99!');

    // Clic en el backdrop NO cierra el modal (dismissOnOutside=false)
    const backdrop = screen.getByTestId('modal-backdrop');
    fireEvent.click(backdrop);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Cerrar con Cancelar
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /cancelar/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Reabrir y verificar que todos los campos están vacíos
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));
    const reopenedDialog = screen.getByRole('dialog');
    expect(within(reopenedDialog).getByLabelText(/contraseña actual/i)).toHaveValue('');
    expect(within(reopenedDialog).getByLabelText(/^nueva contraseña/i)).toHaveValue('');
    expect(within(reopenedDialog).getByLabelText(/confirmar nueva contraseña/i)).toHaveValue('');
  });

  test('Test F: tras éxito anuncia el mensaje con role="status" y mueve el foco al botón "Entrar de nuevo"', async () => {
    setupSession('WAITER', '/terminal-mesero');

    render(
      <TerminalShell>
        <div>Contenido mesero</div>
      </TerminalShell>,
    );

    await screen.findByText('Contenido mesero');
    fireEvent.click(screen.getByRole('button', { name: /cambiar contraseña/i }));
    fillPasswordForm('Actual123!', 'NuevaClave99!', 'NuevaClave99!');
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /actualizar contraseña/i }),
    );

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Contraseña actualizada. Vuelve a entrar con la nueva.');

    const reloginBtn = screen.getByRole('button', { name: 'Entrar de nuevo' });
    expect(reloginBtn).toHaveFocus();
  });
});
