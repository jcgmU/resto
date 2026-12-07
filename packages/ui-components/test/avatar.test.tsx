import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Avatar } from '../src';

describe('Avatar', () => {
  test('con foto muestra la imagen con el nombre como alt', () => {
    render(<Avatar name="Carlos Mesero" src="/fotos/carlos.jpg" />);
    expect(screen.getByRole('img', { name: 'Carlos Mesero' })).toHaveAttribute('src', '/fotos/carlos.jpg');
  });

  test('sin foto muestra las iniciales', () => {
    render(<Avatar name="Carlos Mesero" />);
    expect(screen.getByText('CM')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  test('si la imagen falla vuelve a las iniciales', () => {
    render(<Avatar name="Laura Caja" src="/rota.jpg" />);
    fireEvent.error(screen.getByRole('img', { name: 'Laura Caja' }));
    expect(screen.getByText('LC')).toBeInTheDocument();
  });

  test('un solo nombre da una inicial', () => {
    render(<Avatar name="admin" />);
    expect(screen.getByText('A')).toBeInTheDocument();
  });
});
