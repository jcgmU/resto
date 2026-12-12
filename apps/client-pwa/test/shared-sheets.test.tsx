import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ProductDetailSheet } from '../src/components/ProductDetailSheet';
import { CartSheet } from '../src/components/cart/CartSheet';

const product = {
  id: 'p1',
  name: 'Sopa',
  price: 5000,
  categoryId: 'c1',
  tenantId: 't1',
  isAvailable: true,
  sortOrder: 0,
  modifierGroups: [],
} as any;

test('detalle de producto usa Modal compartido y cierra con Escape', () => {
  const close = jest.fn();
  render(<ProductDetailSheet product={product} isOpen onClose={close} />);
  const dialog = screen.getByRole('dialog', { name: 'Sopa' });
  expect(dialog).toHaveAttribute('data-component', 'modal');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(close).toHaveBeenCalledTimes(1);
});

test('carrito usa Modal compartido y cierra con Escape', () => {
  const close = jest.fn();
  render(<CartSheet isOpen onClose={close} />);
  const dialog = screen.getByRole('dialog', { name: 'Tu Carrito' });
  expect(dialog).toHaveAttribute('data-component', 'modal');
  expect(screen.getByRole('button', { name: 'Cerrar carrito' })).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(close).toHaveBeenCalledTimes(1);
});
