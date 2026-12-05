import React from 'react';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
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

describe('U1 (ronda 3): TerminalShell responsive header (Test G)', () => {
  beforeEach(() => {
    localStorage.clear();
    ApiClient.clearAuth();
    mockPush.mockClear();
    mockReplace.mockClear();
    mockPathname = '/terminal-mesero';
  });

  function setupSession(
    role: 'WAITER' | 'CASHIER' | 'MONITOR' | 'ADMIN',
    pathname: string,
    displayName = 'Nombre Muy Largo De Usuario Que Debe Truncarse En Movil',
  ) {
    mockPathname = pathname;
    ApiClient.token = makeJwt(role);
    ApiClient.refreshToken = 'valid-refresh-token';
    localStorage.setItem(
      'resto_user',
      JSON.stringify({
        displayName,
        ...(role === 'MONITOR' ? { monitorKind: 'kitchen' } : {}),
      }),
    );
  }

  test.each([
    ['WAITER', '/terminal-mesero'],
    ['CASHIER', '/terminal-caja'],
    ['MONITOR', '/monitor'],
    ['ADMIN', '/terminal-mesero'],
  ] as const)(
    'Test G (%s en %s): header y grupo de acciones permiten wrap, nombre de usuario trunca con ellipsis y todos los botones cumplen touch target',
    async (role, pathname) => {
      const longName = 'Nombre Muy Largo De Usuario Que Debe Truncarse En Movil';
      setupSession(role, pathname, longName);

      render(
        <TerminalShell>
          <div>Contenido terminal</div>
        </TerminalShell>,
      );

      expect(await screen.findByText('Contenido terminal')).toBeInTheDocument();

      const header = screen.getByRole('banner');
      expect(header).toHaveStyle({ flexWrap: 'wrap' });

      const changePwdBtn = screen.getByRole('button', { name: 'Cambiar contraseña' });
      const logoutBtn = screen.getByRole('button', { name: 'Cerrar Sesión' });

      const actionsGroup = screen.queryByTestId('terminal-header-actions') ?? logoutBtn.parentElement;
      expect(actionsGroup).not.toBeNull();
      expect(actionsGroup).toContainElement(changePwdBtn);
      expect(actionsGroup).toContainElement(logoutBtn);
      expect(actionsGroup).toHaveStyle({ flexWrap: 'wrap' });

      // Touch target en todos los botones del header
      expect(changePwdBtn).toHaveStyle({ minHeight: 'var(--bento-touch-target)' });
      expect(logoutBtn).toHaveStyle({ minHeight: 'var(--bento-touch-target)' });

      if (role === 'ADMIN') {
        const panelBtn = screen.getByRole('button', { name: /ir al panel/i });
        expect(panelBtn).toBeInTheDocument();
        expect(panelBtn).toHaveStyle({ minHeight: 'var(--bento-touch-target)' });
      }

      // El nombre de usuario trunca con ellipsis sin empujar los botones
      const userNameEl = screen.getByText(longName);
      expect(userNameEl).toHaveStyle({
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      });
    },
  );

  test.each([
    ['WAITER', '/terminal-mesero'],
    ['CASHIER', '/terminal-caja'],
    ['MONITOR', '/monitor'],
    ['ADMIN', '/terminal-mesero'],
  ] as const)(
    'Test H (%s en %s): Cambiar contraseña y Cerrar Sesión comparten contenedor dedicado con flex-wrap: nowrap y sin otros botones',
    async (role, pathname) => {
      setupSession(role, pathname, 'Usuario Operativo');

      render(
        <TerminalShell>
          <div>Contenido terminal</div>
        </TerminalShell>,
      );

      expect(await screen.findByText('Contenido terminal')).toBeInTheDocument();

      const changePwdBtn = screen.getByRole('button', { name: 'Cambiar contraseña' });
      const logoutBtn = screen.getByRole('button', { name: 'Cerrar Sesión' });

      const authActions = screen.getByTestId('terminal-auth-actions');
      expect(authActions).toContainElement(changePwdBtn);
      expect(authActions).toContainElement(logoutBtn);
      expect(authActions).toHaveStyle({ flexWrap: 'nowrap' });
      expect(authActions.querySelectorAll('button')).toHaveLength(2);

      if (role === 'ADMIN') {
        const panelBtn = screen.getByRole('button', { name: /ir al panel/i });
        expect(authActions).not.toContainElement(panelBtn);
      }
    },
  );
});
