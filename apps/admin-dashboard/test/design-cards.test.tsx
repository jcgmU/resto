import React from 'react';
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import { TableCard, TableMapSlot } from '../src/components/mesas/TableCard';

const table = { tableId: 't1', label: 'Mesa 1', status: 'ACTIVE', createdAt: '' };
const statusInfo = { label: 'Ocupada', tone: 'error', slotStatus: 'ocupada' } as const;

test.each([TableCard, TableMapSlot])('la mesa muestra su estado en una tarjeta StatusCard compartida', (Component) => {
  const { container } = render(<Component table={table} statusInfo={statusInfo} onViewQr={() => {}} />);
  expect(container.querySelector('[data-component="status-card"][data-status="occupied"]')).toBeTruthy();
});

test('TableMapSlot seleccionado preserva el borde 2px solid var(--bento-primary)', () => {
  const { container } = render(
    <TableMapSlot table={table} statusInfo={statusInfo} onViewQr={() => {}} selected />
  );
  const card = container.querySelector('[data-component="status-card"][data-status="occupied"]');
  expect(card).toBeTruthy();
  expect(card).toHaveStyle({
    borderWidth: '2px',
    borderStyle: 'solid',
    borderColor: 'var(--bento-primary)',
  });
});
