import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ZoneDTO } from '@packages/shared-types';
import { CreateTableModal } from '../src/components/mesas/CreateTableModal';
import { EditTableModal } from '../src/components/mesas/EditTableModal';
import { CreateTablesBatchModal } from '../src/components/mesas/CreateTablesBatchModal';
import { BatchEditModal } from '../src/components/mesas/BatchEditModal';
import { DeleteTablesDialog } from '../src/components/mesas/DeleteTablesDialog';
import { QrModal } from '../src/components/mesas/QrModal';
import type { TableItem, TableQrData } from '../src/components/mesas/types';

const sampleZones: ZoneDTO[] = [
  { id: 'zone-salon', tenantId: 't-1', name: 'Salón Principal', sortOrder: 1 },
];

const sampleTable: TableItem = {
  tableId: 'tbl-1',
  label: 'Mesa 1',
  status: 'AVAILABLE',
  lifecycle: 'active',
  zoneId: 'zone-salon',
  capacity: 4,
  createdAt: '2026-10-27T10:00:00Z',
};

const sampleQrData: TableQrData = {
  url: 'https://resto.example/t/tbl-1',
  pngDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
};

describe('U1: Modales de Mesas usando Modal compartido (@packages/ui-components/modal)', () => {
  describe('Test A: los 6 modales renderizan un dialog con data-component="modal"', () => {
    test('CreateTableModal renderiza dialog con data-component="modal"', () => {
      render(
        <CreateTableModal
          open={true}
          labelValue=""
          onChangeLabel={jest.fn()}
          error={null}
          creating={false}
          onSubmit={jest.fn()}
          onClose={jest.fn()}
        />
      );
      expect(screen.getByRole('dialog')).toHaveAttribute('data-component', 'modal');
    });

    test('EditTableModal renderiza dialog con data-component="modal"', () => {
      render(
        <EditTableModal
          table={sampleTable}
          zones={sampleZones}
          onClose={jest.fn()}
          onSuccess={jest.fn()}
        />
      );
      expect(screen.getByRole('dialog')).toHaveAttribute('data-component', 'modal');
    });

    test('CreateTablesBatchModal renderiza dialog con data-component="modal"', () => {
      render(
        <CreateTablesBatchModal
          open={true}
          zones={sampleZones}
          onClose={jest.fn()}
          onSuccess={jest.fn()}
        />
      );
      expect(screen.getByRole('dialog')).toHaveAttribute('data-component', 'modal');
    });

    test('BatchEditModal renderiza dialog con data-component="modal"', () => {
      render(
        <BatchEditModal
          open={true}
          tables={[sampleTable]}
          zones={sampleZones}
          onClose={jest.fn()}
          onSuccess={jest.fn()}
        />
      );
      expect(screen.getByRole('dialog')).toHaveAttribute('data-component', 'modal');
    });

    test('DeleteTablesDialog renderiza dialog con data-component="modal"', () => {
      render(
        <DeleteTablesDialog
          open={true}
          tablesToDelete={[sampleTable]}
          occupiedTableIds={new Set()}
          onClose={jest.fn()}
          onCompleted={jest.fn()}
        />
      );
      expect(screen.getByRole('dialog')).toHaveAttribute('data-component', 'modal');
    });

    test('QrModal renderiza dialog con data-component="modal"', () => {
      render(
        <QrModal
          activeTableQr={sampleTable}
          qrData={sampleQrData}
          qrLoading={false}
          qrError={null}
          onRotateQr={jest.fn()}
          onClose={jest.fn()}
        />
      );
      expect(screen.getByRole('dialog')).toHaveAttribute('data-component', 'modal');
    });
  });

  describe('Test B: dismissOnOutside en los 4 modales de formulario y QrModal', () => {
    test('CreateTableModal: click en backdrop NO cierra, Escape SÍ cierra', () => {
      const onClose = jest.fn();
      render(
        <CreateTableModal
          open={true}
          labelValue=""
          onChangeLabel={jest.fn()}
          error={null}
          creating={false}
          onSubmit={jest.fn()}
          onClose={onClose}
        />
      );

      fireEvent.click(screen.getByTestId('modal-backdrop'));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('EditTableModal: click en backdrop NO cierra, Escape SÍ cierra', () => {
      const onClose = jest.fn();
      render(
        <EditTableModal
          table={sampleTable}
          zones={sampleZones}
          onClose={onClose}
          onSuccess={jest.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('modal-backdrop'));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('CreateTablesBatchModal: click en backdrop NO cierra, Escape SÍ cierra', () => {
      const onClose = jest.fn();
      render(
        <CreateTablesBatchModal
          open={true}
          zones={sampleZones}
          onClose={onClose}
          onSuccess={jest.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('modal-backdrop'));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('BatchEditModal: click en backdrop NO cierra, Escape SÍ cierra', () => {
      const onClose = jest.fn();
      render(
        <BatchEditModal
          open={true}
          tables={[sampleTable]}
          zones={sampleZones}
          onClose={onClose}
          onSuccess={jest.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('modal-backdrop'));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('QrModal: click en backdrop SÍ cierra', () => {
      const onClose = jest.fn();
      render(
        <QrModal
          activeTableQr={sampleTable}
          qrData={sampleQrData}
          qrLoading={false}
          qrError={null}
          onRotateQr={jest.fn()}
          onClose={onClose}
        />
      );

      fireEvent.click(screen.getByTestId('modal-backdrop'));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
