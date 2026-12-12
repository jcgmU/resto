import React, { useEffect, useState } from 'react';
import { Modal } from '@packages/ui-components/modal';
import type { ZoneDTO } from '@packages/shared-types';
import type { TableItem } from './types';
import { isTableDisabled, updateTable } from '../../lib/tablesApi';

export interface EditTableModalProps {
  table: TableItem | null;
  zones?: ZoneDTO[];
  onClose: () => void;
  onSuccess: (updated: TableItem) => void | Promise<void>;
}

function formatConflictList(conflicts: unknown): string {
  if (!Array.isArray(conflicts) || conflicts.length === 0) return '';
  const labels = conflicts
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && 'label' in item && typeof (item as any).label === 'string') {
        return (item as any).label;
      }
      return '';
    })
    .filter(Boolean);
  return labels.length > 0 ? ` (${labels.join(', ')})` : '';
}

function getDisplayTitle(label: string): string {
  const trimmed = (label || '').trim();
  if (!trimmed) return 'Mesa';
  return /^\d+$/.test(trimmed) ? `Mesa ${trimmed}` : trimmed;
}

export function EditTableModal({ table, zones = [], onClose, onSuccess }: EditTableModalProps) {
  const [label, setLabel] = useState<string>(table?.label ?? '');
  const [capacityRaw, setCapacityRaw] = useState<string>(String(table?.capacity ?? 4));
  const [zoneId, setZoneId] = useState<string>(table?.zoneId ?? '');
  const [status, setStatus] = useState<'AVAILABLE' | 'DISABLED'>(
    table && isTableDisabled(table) ? 'DISABLED' : 'AVAILABLE'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!table) return;
    setLabel(table.label ?? '');
    setCapacityRaw(String(table.capacity ?? 4));
    setZoneId(table.zoneId ?? '');
    setStatus(isTableDisabled(table) ? 'DISABLED' : 'AVAILABLE');
    setError(null);
    setSaving(false);
  }, [table]);

  if (!table) return null;

  const displayTitle = getDisplayTitle(table.label);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedLabel = label.trim().normalize('NFC');
    if (trimmedLabel.length < 1 || trimmedLabel.length > 40) {
      setError('El nombre de la mesa debe tener entre 1 y 40 caracteres.');
      return;
    }

    const parsedCapacity = Number(capacityRaw);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
      setError('La capacidad debe ser un número entero positivo.');
      return;
    }

    setSaving(true);
    try {
      const patch: {
        label: string;
        capacity: number;
        status: 'AVAILABLE' | 'DISABLED';
        zoneId?: string;
      } = {
        label: trimmedLabel,
        capacity: parsedCapacity,
        status,
      };
      if (zoneId.trim()) {
        patch.zoneId = zoneId.trim();
      }
      const updated = await updateTable(table.tableId, patch);
      await onSuccess(updated);
      onClose();
    } catch (err: any) {
      const conflictSuffix = formatConflictList(err?.details?.conflicts);
      if (err?.code === 'TABLE_LABEL_TAKEN' || err?.status === 409) {
        setError(
          `El nombre de la mesa ya está en uso${conflictSuffix || ` (${trimmedLabel})`}.`
        );
      } else {
        setError(err?.message || 'Error al actualizar la mesa.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={true}
      title={`Editar ${displayTitle}`}
      onClose={onClose}
      maxWidth="440px"
      dismissOnOutside={false}
      footer={<></>}
    >

        {error && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              backgroundColor: 'var(--bento-note-item-bg)',
              color: 'var(--bento-status-occupied-text)',
              border: '1px solid var(--bento-status-occupied)',
              borderRadius: 'var(--bento-inner-radius)',
              marginBottom: '16px',
              fontSize: '0.875rem',
            }}
          >
            {error}
          </div>
        )}

        <form noValidate onSubmit={handleSubmit}>
          <div style={{ marginBottom: '14px' }}>
            <label
              htmlFor="edit-table-label-input"
              style={{
                display: 'block',
                marginBottom: '6px',
                fontSize: '0.875rem',
                fontWeight: 600,
                color: 'var(--bento-text)',
              }}
            >
              Nombre de la mesa
            </label>
            <input
              id="edit-table-label-input"
              type="text"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (error) setError(null);
              }}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: 'var(--bento-inner-radius)',
                border: '1px solid var(--bento-border)',
                backgroundColor: 'var(--bento-subtle)',
                color: 'var(--bento-text)',
                fontSize: '0.95rem',
                boxSizing: 'border-box',
                fontFamily: 'var(--bento-font-body)',
              }}
              autoFocus
            />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: zones.length > 0 ? '140px 1fr' : '1fr',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <div>
              <label
                htmlFor="edit-table-capacity-input"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--bento-text)',
                }}
              >
                Capacidad (Puestos)
              </label>
              <input
                id="edit-table-capacity-input"
                type="number"
                min={1}
                value={capacityRaw}
                onChange={(e) => {
                  setCapacityRaw(e.target.value);
                  if (error) setError(null);
                }}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--bento-inner-radius)',
                  border: '1px solid var(--bento-border)',
                  backgroundColor: 'var(--bento-subtle)',
                  color: 'var(--bento-text)',
                  fontSize: '0.95rem',
                  boxSizing: 'border-box',
                  fontFamily: 'var(--bento-font-body)',
                }}
              />
            </div>

            {zones.length > 0 && (
              <div>
                <label
                  htmlFor="edit-table-zone-select"
                  style={{
                    display: 'block',
                    marginBottom: '6px',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    color: 'var(--bento-text)',
                  }}
                >
                  Zona
                </label>
                <select
                  id="edit-table-zone-select"
                  value={zoneId}
                  onChange={(e) => {
                    setZoneId(e.target.value);
                    if (error) setError(null);
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--bento-inner-radius)',
                    border: '1px solid var(--bento-border)',
                    backgroundColor: 'var(--bento-subtle)',
                    color: 'var(--bento-text)',
                    fontSize: '0.95rem',
                    boxSizing: 'border-box',
                    fontFamily: 'var(--bento-font-body)',
                  }}
                >
                  <option value="">(Sin zona asignada)</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div style={{ marginBottom: '20px' }}>
            <span
              style={{
                display: 'block',
                marginBottom: '6px',
                fontSize: '0.875rem',
                fontWeight: 600,
                color: 'var(--bento-text)',
              }}
            >
              Estado de la mesa
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                aria-pressed={status === 'AVAILABLE'}
                onClick={() => setStatus('AVAILABLE')}
                style={{
                  flex: 1,
                  minHeight: '42px',
                  padding: '8px 12px',
                  borderRadius: 'var(--bento-inner-radius)',
                  border:
                    status === 'AVAILABLE'
                      ? '2px solid var(--bento-primary)'
                      : '1px solid var(--bento-border)',
                  backgroundColor:
                    status === 'AVAILABLE'
                      ? 'var(--bento-primary)'
                      : 'var(--bento-subtle)',
                  color:
                    status === 'AVAILABLE'
                      ? 'var(--bento-card-bg-solid)'
                      : 'var(--bento-text)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontFamily: 'var(--bento-font-body)',
                }}
              >
                Activa (Disponible)
              </button>
              <button
                type="button"
                aria-pressed={status === 'DISABLED'}
                onClick={() => setStatus('DISABLED')}
                style={{
                  flex: 1,
                  minHeight: '42px',
                  padding: '8px 12px',
                  borderRadius: 'var(--bento-inner-radius)',
                  border:
                    status === 'DISABLED'
                      ? '2px solid var(--bento-primary)'
                      : '1px solid var(--bento-border)',
                  backgroundColor:
                    status === 'DISABLED'
                      ? 'var(--bento-primary)'
                      : 'var(--bento-subtle)',
                  color:
                    status === 'DISABLED'
                      ? 'var(--bento-card-bg-solid)'
                      : 'var(--bento-text)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontFamily: 'var(--bento-font-body)',
                }}
              >
                Deshabilitada (Inactiva)
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: '44px',
                padding: '0 18px',
                backgroundColor: 'var(--bento-card-bg-solid)',
                color: 'var(--bento-text)',
                border: '1px solid var(--bento-border)',
                borderRadius: 'var(--bento-pill-radius)',
                cursor: 'pointer',
                fontWeight: 600,
                fontFamily: 'var(--bento-font-body)',
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                minHeight: '44px',
                padding: '0 20px',
                backgroundColor: 'var(--bento-primary)',
                color: 'var(--bento-card-bg-solid)',
                border: '1px solid var(--bento-primary)',
                borderRadius: 'var(--bento-pill-radius)',
                cursor: saving ? 'not-allowed' : 'pointer',
                fontWeight: 600,
                fontFamily: 'var(--bento-font-body)',
              }}
            >
              {saving ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </form>
    </Modal>
  );
}
