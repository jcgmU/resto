import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from '../src';
import { Modal } from '../src/modal';
import { shouldDismissSheet } from '../src/kit/BottomSheet';

const originalMatchMedia = window.matchMedia;

function setTouchTablet(enabled: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string): MediaQueryList => ({
      media: query,
      matches: enabled && query.includes('1024px') && query.includes('pointer: coarse'),
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    }),
  });
}

afterEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: originalMatchMedia });
});

describe('dismissOnOutside', () => {
  test('por defecto (true) un click en el backdrop cierra el modal', () => {
    const onClose = jest.fn();
    render(<Modal open title="Confirmar" onClose={onClose} />);
    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('con dismissOnOutside={false} ignora el click en el backdrop pero Escape y botones siguen cerrando', () => {
    const onClose = jest.fn();
    const onPrimary = jest.fn();
    render(
      <Modal
        open
        title="Editar usuario"
        onClose={onClose}
        dismissOnOutside={false}
        primaryLabel="Guardar"
        onPrimary={onPrimary}
      />,
    );

    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test('con dismissOnOutside={false} en tablet táctil ignora backdrop y arrastre del sheet, pero Escape y Cancelar cierran', () => {
    setTouchTablet(true);
    const onClose = jest.fn();
    render(
      <Modal open title="Clave temporal" onClose={onClose} dismissOnOutside={false}>
        <p>Contenido sensible</p>
      </Modal>,
    );

    expect(screen.getByRole('dialog', { name: 'Clave temporal' })).toHaveAttribute('data-mode', 'sheet');
    expect(screen.getByTestId('bottom-sheet-handle')).toHaveAttribute('data-draggable', 'false');
    expect(shouldDismissSheet(250, 800, false)).toBe(false);

    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).not.toHaveBeenCalled();

    const handle = screen.getByTestId('bottom-sheet-handle');
    fireEvent.pointerDown(handle, { clientY: 100 });
    fireEvent.pointerMove(handle, { clientY: 400 });
    fireEvent.pointerUp(handle, { clientY: 400 });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test('Button se exporta desde el entrypoint principal del paquete', () => {
    const onClick = jest.fn();
    render(<Button variant="primary" onClick={onClick}>Acción</Button>);
    const btn = screen.getByRole('button', { name: 'Acción' });
    expect(btn).toHaveAttribute('data-component', 'button');
    expect(btn).toHaveAttribute('data-variant', 'primary');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
