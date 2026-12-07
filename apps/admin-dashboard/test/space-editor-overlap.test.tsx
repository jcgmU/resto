import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { floorplan, zoneToFloorSpace } from '@packages/shared-types';
import { fetchZones, updateZone } from '../src/lib/api/tables';

jest.mock('../src/lib/api/tables', () => ({ fetchZones: jest.fn(), updateZone: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));

const existingPolygon: floorplan.Polygon = [[0, 0], [2, 0], [2, 2], [0, 2]];
const adjacentPolygon: floorplan.Polygon = [[2, 0], [4, 0], [4, 2], [2, 2]];

const existingZone = { id: 'zona-a', name: 'Salón', sortOrder: 0, polygon: existingPolygon };
const emptyZone = { id: 'zona-b', name: 'Bar', sortOrder: 1 };

beforeEach(() => {
  jest.resetAllMocks();
  (updateZone as jest.Mock).mockImplementation(async (id, input) => ({ id, ...input }));
});

function editor() {
  const Page = require('../src/app/(panel)/mesas/espacios/page').default;
  return render(<Page />);
}

function readDraftPolygon(): floorplan.Polygon {
  return screen
    .getAllByTestId('space-vertex')
    .map((node) => [Number(node.getAttribute('data-x')), Number(node.getAttribute('data-y'))]);
}

test('al pulsar "Crear espacio" coloca el borrador en un hueco libre que no solapa con la zona existente', async () => {
  (fetchZones as jest.Mock).mockResolvedValue([existingZone, emptyZone]);
  editor();

  fireEvent.click(await screen.findByRole('button', { name: /bar/i }));
  fireEvent.click(screen.getByRole('button', { name: /crear espacio/i }));

  const draftPolygon = readDraftPolygon();
  expect(draftPolygon).toHaveLength(4);
  expect(draftPolygon).not.toEqual(existingPolygon);

  const existingSpace = zoneToFloorSpace(existingZone);
  expect(existingSpace).not.toBeNull();
  expect(floorplan.checkSpace(draftPolygon, [existingSpace!])).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: /^guardar$/i })).toBeEnabled();
});

test('muestra alerta de solape y mantiene "Guardar" deshabilitado cuando dos zonas tienen el mismo polígono exacto', async () => {
  const identicalZone = { id: 'zona-dup', name: 'Duplicado', sortOrder: 1, polygon: existingPolygon };
  (fetchZones as jest.Mock).mockResolvedValue([existingZone, identicalZone]);
  editor();

  fireEvent.click(await screen.findByRole('button', { name: /duplicado/i }));

  expect(screen.getByRole('alert')).toHaveTextContent(/solap/i);
  expect(screen.getByRole('button', { name: /^guardar$/i })).toBeDisabled();
});

test('una zona adyacente es válida, pero al invadir la zona contigua con teclado activa alerta y bloquea "Guardar"', async () => {
  const adjacentZone = { id: 'zona-adj', name: 'Anexo', sortOrder: 1, polygon: adjacentPolygon };
  (fetchZones as jest.Mock).mockResolvedValue([existingZone, adjacentZone]);
  editor();

  fireEvent.click(await screen.findByRole('button', { name: /anexo/i }));
  expect(screen.queryByRole('alert')).toBeNull();

  const topLeftVertex = screen.getAllByTestId('space-vertex')[0];
  fireEvent.keyDown(topLeftVertex, { key: 'ArrowLeft' });

  expect(screen.getByRole('alert')).toHaveTextContent(/solap/i);
  expect(screen.getByRole('button', { name: /^guardar$/i })).toBeDisabled();
});
