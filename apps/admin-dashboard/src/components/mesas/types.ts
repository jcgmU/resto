import type { TableLifecycle, TableStatus } from '@packages/shared-types';

export const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface TableItem {
  tableId: string;
  label: string;
  status: TableStatus | string;
  lifecycle?: TableLifecycle;
  zoneId?: string;
  capacity?: number;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
  tenantId?: string;
}

export interface TableQrData {
  url: string;
  pngDataUrl: string;
}

export interface SessionItem {
  id?: string;
  sessionId?: string;
  tableId: string;
  status: string;
}

export interface TableStatusInfo {
  label: 'Deshabilitada' | 'Ocupada' | 'Reservada' | 'Disponible';
  tone: 'neutral' | 'error' | 'warning' | 'ok';
  slotStatus: 'deshabilitada' | 'ocupada' | 'reservada' | 'libre';
}
