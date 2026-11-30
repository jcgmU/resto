"use client";
import React, { useState, useEffect, useCallback } from 'react';
import {
  EmptyState,
  ErrorState,
  Skeleton,
  BentoCard,
  TabsPill,
  StatusChip,
  ModalConfirm,
  Toast,
} from '@packages/ui-components';
import type { InvoiceMode, MonitorKind, OperatingMode } from '@packages/shared-types';
import { ApiClient } from '../../../lib/api';
import { getUserRole, type UserRole } from '../../../lib/auth';
import {
  listTeam,
  createTeamMember,
  updateTeamMember,
  setTeamMemberActive,
  resetTeamMemberPassword,
  changePassword,
  type TeamMemberDTO,
  type ManageableTeamRole,
} from '../../../lib/api/team';
import { fetchTenantSettings, updateTenantSettings } from '../../../lib/api/settings';

export interface AjustesViewProps {
  initialLoading?: boolean;
  initialError?: string | null;
  defaultTab?: string;
}

type CreatableRole = 'MANAGER' | 'WAITER' | 'CASHIER' | 'MONITOR';

const CREATABLE_ROLE_OPTIONS: ReadonlyArray<{ value: CreatableRole; label: string }> = [
  { value: 'WAITER', label: 'Mesero (Terminal Móvil)' },
  { value: 'CASHIER', label: 'Caja (Terminal de Cobro)' },
  { value: 'MONITOR', label: 'Monitor KDS (Cocina / Bar)' },
  { value: 'MANAGER', label: 'Encargado (Operaciones)' },
];

const ROLE_DISPLAY_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  MANAGER: 'Encargado',
  WAITER: 'Mesero',
  CASHIER: 'Caja',
  MONITOR: 'Monitor KDS',
  STAFF: 'Staff',
  CUSTOMER: 'Cliente',
};

function getCurrentUserIdFromToken(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    let decoded = '';
    if (typeof window !== 'undefined' && typeof window.atob === 'function') {
      decoded = window.atob(padded);
    } else if (typeof Buffer !== 'undefined') {
      decoded = Buffer.from(padded, 'base64').toString('utf-8');
    }
    if (!decoded) return null;
    const parsed = JSON.parse(decoded);
    const id = parsed?.sub || parsed?.userId || parsed?.id;
    return typeof id === 'string' && id.trim() ? id : null;
  } catch {
    return null;
  }
}

function generatePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*';
  let pass = 'Resto!';
  for (let i = 0; i < 6; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 'var(--bento-touch-target)',
  padding: '8px 12px',
  borderRadius: 'var(--bento-inner-radius)',
  border: '1px solid var(--bento-border)',
  backgroundColor: 'var(--bento-card-bg-solid)',
  color: 'var(--bento-text-strong)',
  fontFamily: 'var(--bento-font-body)',
  fontSize: '0.875rem',
  boxSizing: 'border-box',
};

const primaryButtonStyle: React.CSSProperties = {
  minHeight: 'var(--bento-touch-target)',
  padding: '0 20px',
  backgroundColor: 'var(--bento-primary)',
  color: 'var(--bento-card-bg-solid)',
  border: '1px solid var(--bento-primary)',
  borderRadius: 'var(--bento-pill-radius)',
  fontFamily: 'var(--bento-font-body)',
  fontWeight: 600,
  fontSize: '0.875rem',
  cursor: 'pointer',
};

const secondaryButtonStyle: React.CSSProperties = {
  minHeight: 'var(--bento-touch-target)',
  padding: '0 16px',
  backgroundColor: 'transparent',
  color: 'var(--bento-text)',
  border: '1px solid var(--bento-border)',
  borderRadius: 'var(--bento-pill-radius)',
  fontFamily: 'var(--bento-font-body)',
  fontWeight: 600,
  fontSize: '0.875rem',
  cursor: 'pointer',
};

const actionButtonStyle: React.CSSProperties = {
  minHeight: 'var(--bento-touch-target)',
  padding: '0 12px',
  backgroundColor: 'var(--bento-card-bg-solid)',
  color: 'var(--bento-text)',
  border: '1px solid var(--bento-border)',
  borderRadius: 'var(--bento-inner-radius)',
  fontFamily: 'var(--bento-font-body)',
  fontSize: '0.75rem',
  fontWeight: 600,
  cursor: 'pointer',
};

const modalBackdropStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'color-mix(in srgb, var(--bento-page-bg) 70%, transparent)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  padding: '16px',
};

const modalCardStyle: React.CSSProperties = {
  backgroundColor: 'var(--bento-card-bg-solid)',
  color: 'var(--bento-text)',
  borderRadius: 'var(--bento-card-radius)',
  border: '1px solid var(--bento-border)',
  boxShadow: 'var(--bento-card-shadow)',
  padding: '24px',
  maxWidth: '480px',
  width: '100%',
  boxSizing: 'border-box',
  fontFamily: 'var(--bento-font-body)',
};

const alertErrorStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--bento-inner-radius)',
  backgroundColor: 'var(--bento-status-occupied-bg)',
  border: '1px solid var(--bento-note-item-border)',
  color: 'var(--bento-status-occupied-text)',
  fontSize: '0.875rem',
  marginBottom: '16px',
};

export function AjustesView({
  initialLoading = false,
  initialError = null,
  defaultTab,
}: AjustesViewProps) {
  const [role, setRole] = useState<UserRole | null>(() => getUserRole(ApiClient.token));
  const [currentUserId, setCurrentUserId] = useState<string | null>(() =>
    getCurrentUserIdFromToken(ApiClient.token)
  );

  const isAdmin = role === 'ADMIN';
  const canViewTeamAndSettings = role === 'ADMIN' || role === 'MANAGER';

  const availableTabs = canViewTeamAndSettings
    ? [
        { id: 'equipo', label: 'Equipo' },
        { id: 'facturacion', label: 'Facturación' },
        { id: 'local', label: 'Ajustes del local' },
        { id: 'seguridad', label: 'Mi contraseña' },
      ]
    : [{ id: 'seguridad', label: 'Mi contraseña' }];

  const [activeTab, setActiveTab] = useState<string>(
    defaultTab || (getUserRole(ApiClient.token) === 'ADMIN' || getUserRole(ApiClient.token) === 'MANAGER' ? 'equipo' : 'seguridad')
  );

  useEffect(() => {
    const currentRole = getUserRole(ApiClient.token);
    const uid = getCurrentUserIdFromToken(ApiClient.token);
    setRole(currentRole);
    setCurrentUserId(uid);
    if (!defaultTab) {
      const canSeeTeam = currentRole === 'ADMIN' || currentRole === 'MANAGER';
      setActiveTab(canSeeTeam ? 'equipo' : 'seguridad');
    }
  }, [defaultTab]);

  useEffect(() => {
    if (!canViewTeamAndSettings && activeTab !== 'seguridad') {
      setActiveTab('seguridad');
    }
  }, [canViewTeamAndSettings, activeTab]);

  // Estado del equipo
  const [team, setTeam] = useState<TeamMemberDTO[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(initialLoading);
  const [errorTeam, setErrorTeam] = useState<string | null>(initialError);

  // Estado de ajustes del local y facturación
  const [invoiceMode, setInvoiceMode] = useState<InvoiceMode>('simple');
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [operatingMode, setOperatingMode] = useState<OperatingMode>('hybrid');
  const [estimatedPrepMinutes, setEstimatedPrepMinutes] = useState<number>(18);
  const [savingLocalSettings, setSavingLocalSettings] = useState(false);
  const [localSettingsError, setLocalSettingsError] = useState<string | null>(null);

  // Toasts
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modal Agregar Miembro
  const [showAddModal, setShowAddModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<CreatableRole>('WAITER');
  const [newMonitorKind, setNewMonitorKind] = useState<MonitorKind>('kitchen');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Modal Editar Miembro (nombre, rol, monitorKind)
  const [editModalData, setEditModalData] = useState<{
    open: boolean;
    user?: TeamMemberDTO;
    displayName: string;
    selectedRole: ManageableTeamRole;
    monitorKind: MonitorKind;
    error: string | null;
    submitting: boolean;
  }>({
    open: false,
    displayName: '',
    selectedRole: 'WAITER',
    monitorKind: 'kitchen',
    error: null,
    submitting: false,
  });

  // Modal Confirmar Desactivar / Reactivar
  const [confirmModalData, setConfirmModalData] = useState<{
    open: boolean;
    user?: TeamMemberDTO;
    action: 'disable' | 'enable';
  }>({ open: false, action: 'disable' });

  // Modal Restablecer Contraseña
  const [resetModalData, setResetModalData] = useState<{
    open: boolean;
    user?: TeamMemberDTO;
    customPassword: string;
    error: string | null;
  }>({ open: false, customPassword: '', error: null });

  // Formulario Cambiar Contraseña Propia
  const [currentPassword, setCurrentPassword] = useState('');
  const [changeNewPassword, setChangeNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submittingPassword, setSubmittingPassword] = useState(false);

  const fetchTeam = useCallback(async () => {
    if (!canViewTeamAndSettings) return;
    setLoadingTeam(true);
    setErrorTeam(null);
    try {
      const res = await listTeam();
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      setTeam(list);
    } catch (err: any) {
      setErrorTeam(err?.message || 'Error al cargar la lista de miembros');
    } finally {
      setLoadingTeam(false);
    }
  }, [canViewTeamAndSettings]);

  const loadSettings = useCallback(async () => {
    if (!canViewTeamAndSettings) return;
    try {
      const settings = await fetchTenantSettings();
      if (settings?.invoiceMode === 'simple' || settings?.invoiceMode === 'dian') {
        setInvoiceMode(settings.invoiceMode);
      }
      if (settings?.operatingMode === 'hybrid' || settings?.operatingMode === 'waiter_only') {
        setOperatingMode(settings.operatingMode);
      }
      if (typeof settings?.estimatedPrepMinutes === 'number') {
        setEstimatedPrepMinutes(settings.estimatedPrepMinutes);
      }
    } catch {
      // No bloquear la vista de equipo si el endpoint de settings no está disponible
    }
  }, [canViewTeamAndSettings]);

  useEffect(() => {
    if (canViewTeamAndSettings) {
      fetchTeam();
      loadSettings();
    }
  }, [canViewTeamAndSettings, fetchTeam, loadSettings]);

  const resetAddForm = () => {
    setNewEmail('');
    setNewName('');
    setNewRole('WAITER');
    setNewMonitorKind('kitchen');
    setNewPassword('');
    setShowNewPassword(false);
    setAddError(null);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    if (!newEmail.trim() || !newName.trim() || !newPassword) {
      setAddError('Todos los campos son obligatorios');
      return;
    }
    if (newPassword.length < 8) {
      setAddError('La contraseña debe tener al menos 8 caracteres');
      return;
    }

    setSubmittingAdd(true);
    try {
      await createTeamMember({
        email: newEmail.trim().toLowerCase(),
        displayName: newName.trim(),
        role: newRole,
        password: newPassword,
        ...(newRole === 'MONITOR' ? { monitorKind: newMonitorKind } : {}),
      });
      setToastMessage('Miembro del equipo agregado exitosamente');
      setShowAddModal(false);
      resetAddForm();
      await fetchTeam();
    } catch (err: any) {
      setAddError(err?.message || 'Error al crear el miembro');
    } finally {
      setSubmittingAdd(false);
    }
  };

  const openEditModal = (member: TeamMemberDTO) => {
    const initialRole: ManageableTeamRole =
      member.role === 'ADMIN' || member.role === 'CUSTOMER'
        ? 'MANAGER'
        : (member.role as ManageableTeamRole);
    const initialMonitorKind: MonitorKind =
      member.monitorKind === 'bar' ? 'bar' : 'kitchen';

    setEditModalData({
      open: true,
      user: member,
      displayName: member.displayName || '',
      selectedRole: initialRole,
      monitorKind: initialMonitorKind,
      error: null,
      submitting: false,
    });
  };

  const handleUpdateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = editModalData.user;
    if (!user) return;

    const trimmedName = editModalData.displayName.trim();
    if (!trimmedName) {
      setEditModalData((prev) => ({ ...prev, error: 'El nombre es obligatorio' }));
      return;
    }

    const isSelf = Boolean(currentUserId && user.id === currentUserId);
    const isTargetAdmin = user.role === 'ADMIN';

    setEditModalData((prev) => ({ ...prev, error: null, submitting: true }));
    try {
      const payload: {
        displayName: string;
        role?: ManageableTeamRole;
        monitorKind?: MonitorKind | null;
      } = {
        displayName: trimmedName,
      };

      if (!isSelf && !isTargetAdmin) {
        payload.role = editModalData.selectedRole;
        if (editModalData.selectedRole === 'MONITOR') {
          payload.monitorKind = editModalData.monitorKind;
        }
      }

      await updateTeamMember(user.id, payload);
      setToastMessage('Miembro actualizado exitosamente');
      setEditModalData({
        open: false,
        displayName: '',
        selectedRole: 'WAITER',
        monitorKind: 'kitchen',
        error: null,
        submitting: false,
      });
      await fetchTeam();
    } catch (err: any) {
      setEditModalData((prev) => ({
        ...prev,
        error: err?.message || 'Error al actualizar miembro',
        submitting: false,
      }));
    }
  };

  const handleToggleActive = async () => {
    const user = confirmModalData.user;
    if (!user) return;
    const makeActive = confirmModalData.action === 'enable';
    try {
      await setTeamMemberActive(user.id, makeActive);
      setToastMessage(makeActive ? 'Usuario reactivado' : 'Usuario desactivado');
      setConfirmModalData({ open: false, action: 'disable' });
      await fetchTeam();
    } catch (err: any) {
      setToastMessage(err?.message || 'Error al cambiar estado');
    }
  };

  const handleResetPassword = async () => {
    const user = resetModalData.user;
    if (!user) return;
    const pwd = resetModalData.customPassword.trim();
    if (pwd && pwd.length < 8) {
      setResetModalData((prev) => ({
        ...prev,
        error: 'La contraseña debe tener al menos 8 caracteres',
      }));
      return;
    }
    try {
      const res = await resetTeamMemberPassword(user.id, pwd || undefined);
      setToastMessage(
        `Contraseña restablecida. Nueva: ${res?.data?.password || pwd || 'generada'}`
      );
      setResetModalData({ open: false, customPassword: '', error: null });
      await fetchTeam();
    } catch (err: any) {
      setResetModalData((prev) => ({
        ...prev,
        error: err?.message || 'Error al restablecer contraseña',
      }));
    }
  };

  const handleUpdateInvoiceMode = async (mode: InvoiceMode) => {
    setSavingInvoice(true);
    try {
      await updateTenantSettings({ invoiceMode: mode });
      setInvoiceMode(mode);
      setToastMessage(
        `Modo de facturación actualizado a ${mode === 'dian' ? 'DIAN via Moca' : 'Simple (sin DIAN)'}`
      );
    } catch (err: any) {
      setToastMessage(err?.message || 'Error al actualizar facturación');
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleSaveLocalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalSettingsError(null);
    if (
      !Number.isInteger(estimatedPrepMinutes) ||
      estimatedPrepMinutes < 5 ||
      estimatedPrepMinutes > 120
    ) {
      setLocalSettingsError('El tiempo límite estimado debe estar entre 5 y 120 minutos');
      return;
    }

    setSavingLocalSettings(true);
    try {
      await updateTenantSettings({
        operatingMode,
        estimatedPrepMinutes,
      });
      setToastMessage('Ajustes del local actualizados');
    } catch (err: any) {
      setLocalSettingsError(err?.message || 'Error al guardar ajustes del local');
    } finally {
      setSavingLocalSettings(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (!currentPassword || !changeNewPassword) {
      setPasswordError('Ingresa la contraseña actual y la nueva');
      return;
    }
    if (changeNewPassword.length < 8) {
      setPasswordError('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }
    if (changeNewPassword !== confirmNewPassword) {
      setPasswordError('Las nuevas contraseñas no coinciden');
      return;
    }

    setSubmittingPassword(true);
    try {
      await changePassword({
        currentPassword,
        newPassword: changeNewPassword,
      });
      setToastMessage('Tu contraseña ha sido actualizada exitosamente');
      setCurrentPassword('');
      setChangeNewPassword('');
      setConfirmNewPassword('');
    } catch (err: any) {
      setPasswordError(err?.message || 'Error al cambiar la contraseña');
    } finally {
      setSubmittingPassword(false);
    }
  };

  const isEditingSelf = Boolean(
    editModalData.user && currentUserId && editModalData.user.id === currentUserId
  );
  const isEditingAdmin = editModalData.user?.role === 'ADMIN';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%' }}>
      {/* Toast Feedback */}
      {toastMessage && (
        <div style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 1100 }}>
          <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} duration={4000} />
        </div>
      )}

      {/* Tabs */}
      <TabsPill
        tabs={availableTabs}
        value={activeTab}
        onChange={(tab) => setActiveTab(tab)}
        ariaLabel="Secciones de ajustes"
      />

      {/* Pestaña: Equipo (ADMIN gestiona, MANAGER solo lectura) */}
      {activeTab === 'equipo' && canViewTeamAndSettings && (
        <BentoCard
          style={{
            backgroundColor: 'var(--bento-card-bg-solid)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: '1.25rem',
                  fontFamily: 'var(--bento-font-heading)',
                  color: 'var(--bento-text-strong)',
                }}
              >
                Gestión de Equipo
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
                {isAdmin
                  ? 'Administra los perfiles de tu restaurante (Encargado, Mesero, Caja y Monitor KDS).'
                  : 'Vista de solo lectura del equipo del restaurante.'}
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                data-testid="add-member-button"
                onClick={() => {
                  resetAddForm();
                  setShowAddModal(true);
                }}
                style={primaryButtonStyle}
              >
                + Agregar miembro
              </button>
            )}
          </div>

          {loadingTeam ? (
            <Skeleton height="160px" />
          ) : errorTeam ? (
            <ErrorState title="Error al cargar equipo" message={errorTeam} onRetry={fetchTeam} />
          ) : team.length === 0 ? (
            <EmptyState
              title="Sin miembros en el equipo"
              description="Aún no has agregado colaboradores a tu restaurante."
            />
          ) : (
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  textAlign: 'left',
                  fontSize: '0.875rem',
                }}
              >
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--bento-border)' }}>
                    <th style={{ padding: '12px 8px', color: 'var(--bento-text-muted)' }}>Nombre</th>
                    <th style={{ padding: '12px 8px', color: 'var(--bento-text-muted)' }}>Email</th>
                    <th style={{ padding: '12px 8px', color: 'var(--bento-text-muted)' }}>Rol</th>
                    <th style={{ padding: '12px 8px', color: 'var(--bento-text-muted)' }}>Detalle</th>
                    <th style={{ padding: '12px 8px', color: 'var(--bento-text-muted)' }}>Estado</th>
                    {isAdmin && (
                      <th
                        style={{
                          padding: '12px 8px',
                          textAlign: 'right',
                          color: 'var(--bento-text-muted)',
                        }}
                      >
                        Acciones
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {team.map((member) => {
                    const isActive = member.status === 'ACTIVE';
                    const isSelf = Boolean(currentUserId && member.id === currentUserId);
                    const isTargetAdmin = member.role === 'ADMIN';
                    const roleText = ROLE_DISPLAY_LABELS[member.role] || member.role;
                    const detailText =
                      member.role === 'MONITOR'
                        ? member.monitorKind === 'bar'
                          ? 'Bar'
                          : 'Cocina'
                        : '—';

                    return (
                      <tr
                        key={member.id}
                        data-testid={`team-row-${member.id}`}
                        style={{ borderBottom: '1px solid var(--bento-border)' }}
                      >
                        <td
                          style={{
                            padding: '14px 8px',
                            fontWeight: 600,
                            color: 'var(--bento-text-strong)',
                          }}
                        >
                          {member.displayName}
                        </td>
                        <td style={{ padding: '14px 8px', color: 'var(--bento-text-muted)' }}>
                          {member.email}
                        </td>
                        <td style={{ padding: '14px 8px' }}>
                          <span
                            data-role={member.role}
                            style={{
                              display: 'inline-block',
                              padding: '2px 10px',
                              borderRadius: 'var(--bento-pill-radius)',
                              backgroundColor: 'var(--bento-subtle)',
                              border: '1px solid var(--bento-border)',
                              color: 'var(--bento-text)',
                              fontWeight: 600,
                              fontSize: '0.75rem',
                            }}
                          >
                            {roleText} ({member.role})
                          </span>
                        </td>
                        <td style={{ padding: '14px 8px', color: 'var(--bento-text-muted)' }}>
                          {detailText}
                        </td>
                        <td style={{ padding: '14px 8px' }}>
                          <StatusChip
                            label={isActive ? 'Activo' : 'Desactivado'}
                            tone={isActive ? 'ok' : 'error'}
                          />
                        </td>
                        {isAdmin && (
                          <td style={{ padding: '14px 8px', textAlign: 'right' }}>
                            <div
                              style={{
                                display: 'inline-flex',
                                gap: '8px',
                                justifyContent: 'flex-end',
                                flexWrap: 'wrap',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => openEditModal(member)}
                                style={actionButtonStyle}
                              >
                                Editar
                              </button>
                              {!isSelf && !isTargetAdmin && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmModalData({
                                      open: true,
                                      user: member,
                                      action: isActive ? 'disable' : 'enable',
                                    })
                                  }
                                  style={{
                                    ...actionButtonStyle,
                                    backgroundColor: isActive
                                      ? 'var(--bento-card-bg-solid)'
                                      : 'var(--bento-status-available-bg)',
                                    color: isActive
                                      ? 'var(--bento-status-occupied-text)'
                                      : 'var(--bento-status-available-text)',
                                  }}
                                >
                                  {isActive ? 'Desactivar' : 'Activar'}
                                </button>
                              )}
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setResetModalData({
                                      open: true,
                                      user: member,
                                      customPassword: generatePassword(),
                                      error: null,
                                    })
                                  }
                                  style={actionButtonStyle}
                                >
                                  Clave
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </BentoCard>
      )}

      {/* Pestaña: Facturación (ADMIN y MANAGER) */}
      {activeTab === 'facturacion' && canViewTeamAndSettings && (
        <BentoCard
          style={{
            backgroundColor: 'var(--bento-card-bg-solid)',
            padding: '24px',
          }}
        >
          <div style={{ marginBottom: '16px' }}>
            <h2
              style={{
                margin: 0,
                fontSize: '1.25rem',
                fontFamily: 'var(--bento-font-heading)',
                color: 'var(--bento-text-strong)',
              }}
            >
              Facturación Electrónica
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
              Configuración del modo de emisión de comprobantes fiscales por restaurante.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <label
              data-testid="invoice-mode-simple"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '14px 16px',
                borderRadius: 'var(--bento-inner-radius)',
                border: `1px solid ${invoiceMode === 'simple' ? 'var(--bento-primary)' : 'var(--bento-border)'}`,
                backgroundColor: invoiceMode === 'simple' ? 'var(--bento-subtle)' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="invoiceMode"
                checked={invoiceMode === 'simple'}
                onChange={() => handleUpdateInvoiceMode('simple')}
                disabled={savingInvoice}
              />
              <div>
                <div style={{ fontWeight: 600, color: 'var(--bento-text-strong)', fontSize: '0.875rem' }}>
                  Simple (sin DIAN)
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--bento-text-muted)', marginTop: '2px' }}>
                  Comprobantes de pago internos del restaurante. No emite factura electrónica ante la autoridad tributaria.
                </div>
              </div>
            </label>

            <label
              data-testid="invoice-mode-dian"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '14px 16px',
                borderRadius: 'var(--bento-inner-radius)',
                border: `1px solid ${invoiceMode === 'dian' ? 'var(--bento-primary)' : 'var(--bento-border)'}`,
                backgroundColor: invoiceMode === 'dian' ? 'var(--bento-subtle)' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="invoiceMode"
                checked={invoiceMode === 'dian'}
                onChange={() => handleUpdateInvoiceMode('dian')}
                disabled={savingInvoice}
              />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, color: 'var(--bento-text-strong)', fontSize: '0.875rem' }}>
                    DIAN via Moca
                  </span>
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--bento-pill-radius)',
                      backgroundColor: 'var(--bento-note-general-bg)',
                      border: '1px solid var(--bento-note-general-border)',
                      fontSize: '0.6875rem',
                      fontWeight: 600,
                      color: 'var(--bento-status-reserved-text)',
                    }}
                  >
                    Requiere credenciales configuradas
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--bento-text-muted)', marginTop: '2px' }}>
                  Emite factura electrónica a través de Moca (requiere MOCA_API_URL, MOCA_ACCOUNT_ID y MOCA_API_KEY).
                </div>
              </div>
            </label>
          </div>
        </BentoCard>
      )}

      {/* Pestaña: Ajustes del local (ADMIN y MANAGER) */}
      {activeTab === 'local' && canViewTeamAndSettings && (
        <BentoCard
          style={{
            backgroundColor: 'var(--bento-card-bg-solid)',
            padding: '24px',
            maxWidth: '640px',
            width: '100%',
          }}
        >
          <h2
            style={{
              margin: '0 0 8px 0',
              fontSize: '1.25rem',
              fontFamily: 'var(--bento-font-heading)',
              color: 'var(--bento-text-strong)',
            }}
          >
            Ajustes del local
          </h2>
          <p style={{ margin: '0 0 20px 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
            Preferencias operativas del restaurante y tiempo límite estimado en cocina (SLA).
          </p>

          {localSettingsError && (
            <div role="alert" style={alertErrorStyle}>
              {localSettingsError}
            </div>
          )}

          <form
            onSubmit={handleSaveLocalSettings}
            style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            <div>
              <label
                htmlFor="operatingModeSelect"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--bento-text-strong)',
                }}
              >
                Modo de operación
              </label>
              <select
                id="operatingModeSelect"
                value={operatingMode}
                onChange={(e) => setOperatingMode(e.target.value as OperatingMode)}
                style={inputStyle}
              >
                <option value="hybrid">Híbrido (QR + Meseros)</option>
                <option value="waiter_only">Solo Meseros (QR Inactivo)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="slaMinutesInput"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--bento-text-strong)',
                }}
              >
                Tiempo límite estimado de cocina (minutos)
              </label>
              <input
                id="slaMinutesInput"
                type="number"
                min={5}
                max={120}
                value={estimatedPrepMinutes}
                onChange={(e) => setEstimatedPrepMinutes(Number(e.target.value))}
                style={inputStyle}
              />
              <span
                style={{
                  display: 'block',
                  marginTop: '4px',
                  fontSize: '0.75rem',
                  color: 'var(--bento-text-muted)',
                }}
              >
                Valor permitido: entre 5 y 120 minutos.
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                disabled={savingLocalSettings}
                style={{
                  ...primaryButtonStyle,
                  cursor: savingLocalSettings ? 'not-allowed' : 'pointer',
                  opacity: savingLocalSettings ? 0.7 : 1,
                }}
              >
                {savingLocalSettings ? 'Guardando...' : 'Guardar ajustes'}
              </button>
            </div>
          </form>
        </BentoCard>
      )}

      {/* Pestaña: Mi contraseña (ADMIN, MANAGER, STAFF) */}
      {activeTab === 'seguridad' && (
        <BentoCard
          style={{
            backgroundColor: 'var(--bento-card-bg-solid)',
            padding: '24px',
            maxWidth: '560px',
            width: '100%',
          }}
        >
          <h2
            style={{
              margin: '0 0 8px 0',
              fontSize: '1.25rem',
              fontFamily: 'var(--bento-font-heading)',
              color: 'var(--bento-text-strong)',
            }}
          >
            Cambiar mi Contraseña
          </h2>
          <p style={{ margin: '0 0 20px 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
            Actualiza tu contraseña de acceso para mantener la seguridad de tu cuenta.
          </p>

          {passwordError && (
            <div role="alert" style={alertErrorStyle}>
              {passwordError}
            </div>
          )}

          <form
            noValidate
            onSubmit={handleChangeOwnPassword}
            style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            <div>
              <label
                htmlFor="currentPassword"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--bento-text-strong)',
                }}
              >
                Contraseña actual
              </label>
              <input
                id="currentPassword"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Tu contraseña actual"
                style={inputStyle}
              />
            </div>

            <div>
              <label
                htmlFor="newPassword"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--bento-text-strong)',
                }}
              >
                Nueva contraseña (mínimo 8 caracteres)
              </label>
              <input
                id="newPassword"
                type="password"
                value={changeNewPassword}
                onChange={(e) => setChangeNewPassword(e.target.value)}
                placeholder="Nueva contraseña segura"
                style={inputStyle}
              />
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--bento-text-strong)',
                }}
              >
                Confirmar nueva contraseña
              </label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Repite la nueva contraseña"
                style={inputStyle}
              />
            </div>

            <button
              type="submit"
              disabled={submittingPassword}
              style={{
                ...primaryButtonStyle,
                marginTop: '8px',
                cursor: submittingPassword ? 'not-allowed' : 'pointer',
                opacity: submittingPassword ? 0.7 : 1,
              }}
            >
              {submittingPassword ? 'Actualizando...' : 'Actualizar contraseña'}
            </button>
          </form>
        </BentoCard>
      )}

      {/* Modal Agregar Miembro (solo ADMIN) */}
      {showAddModal && isAdmin && (
        <div role="dialog" aria-modal="true" aria-labelledby="add-member-title" style={modalBackdropStyle}>
          <div style={modalCardStyle}>
            <h3
              id="add-member-title"
              style={{
                margin: '0 0 8px 0',
                fontSize: '1.25rem',
                fontFamily: 'var(--bento-font-heading)',
                color: 'var(--bento-text-strong)',
              }}
            >
              Agregar nuevo miembro
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
              Crea una cuenta activa para un colaborador del restaurante.
            </p>

            {addError && (
              <div role="alert" style={alertErrorStyle}>
                {addError}
              </div>
            )}

            <form
              noValidate
              onSubmit={handleAddMember}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div>
                <label
                  htmlFor="add-member-email"
                  style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                >
                  Email
                </label>
                <input
                  id="add-member-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="ejemplo@restaurante.com"
                  style={inputStyle}
                />
              </div>

              <div>
                <label
                  htmlFor="add-member-name"
                  style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                >
                  Nombre completo
                </label>
                <input
                  id="add-member-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Juan Pérez"
                  style={inputStyle}
                />
              </div>

              <div>
                <label
                  htmlFor="add-member-role"
                  style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                >
                  Rol
                </label>
                <select
                  id="add-member-role"
                  data-testid="create-role-select"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as CreatableRole)}
                  style={inputStyle}
                >
                  {CREATABLE_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {newRole === 'MONITOR' && (
                <div>
                  <label
                    htmlFor="add-member-monitor-kind"
                    style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                  >
                    Tipo de monitor
                  </label>
                  <select
                    id="add-member-monitor-kind"
                    data-testid="create-monitor-kind-select"
                    value={newMonitorKind}
                    onChange={(e) => setNewMonitorKind(e.target.value as MonitorKind)}
                    style={inputStyle}
                  >
                    <option value="kitchen">Cocina</option>
                    <option value="bar">Bar</option>
                  </select>
                </div>
              )}

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="add-member-password" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                    Contraseña inicial
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generatePassword())}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--bento-primary)',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Generar aleatoria
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                  <input
                    id="add-member-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    style={actionButtonStyle}
                  >
                    {showNewPassword ? 'Ocultar' : 'Ver'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    resetAddForm();
                  }}
                  style={secondaryButtonStyle}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingAdd}
                  style={{
                    ...primaryButtonStyle,
                    cursor: submittingAdd ? 'not-allowed' : 'pointer',
                    opacity: submittingAdd ? 0.7 : 1,
                  }}
                >
                  {submittingAdd ? 'Guardando...' : 'Crear miembro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Miembro (nombre, rol, monitorKind) */}
      {editModalData.open && editModalData.user && isAdmin && (
        <div role="dialog" aria-modal="true" aria-labelledby="edit-member-title" style={modalBackdropStyle}>
          <div style={modalCardStyle}>
            <h3
              id="edit-member-title"
              style={{
                margin: '0 0 8px 0',
                fontSize: '1.25rem',
                fontFamily: 'var(--bento-font-heading)',
                color: 'var(--bento-text-strong)',
              }}
            >
              Editar miembro
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
              Actualizar datos de {editModalData.user.email}.
            </p>

            {editModalData.error && (
              <div role="alert" style={alertErrorStyle}>
                {editModalData.error}
              </div>
            )}

            <form
              noValidate
              onSubmit={handleUpdateMember}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div>
                <label
                  htmlFor="edit-member-name"
                  style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                >
                  Nombre completo
                </label>
                <input
                  id="edit-member-name"
                  data-testid="edit-name-input"
                  type="text"
                  value={editModalData.displayName}
                  onChange={(e) =>
                    setEditModalData((prev) => ({ ...prev, displayName: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>

              <div>
                <label
                  htmlFor="edit-member-role"
                  style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                >
                  Rol
                </label>
                {isEditingSelf || isEditingAdmin ? (
                  <div
                    data-testid="edit-role-readonly"
                    style={{
                      ...inputStyle,
                      backgroundColor: 'var(--bento-subtle)',
                      color: 'var(--bento-text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {ROLE_DISPLAY_LABELS[editModalData.user.role] || editModalData.user.role} (
                    {editModalData.user.role}) —{' '}
                    {isEditingSelf
                      ? 'No puedes cambiar tu propio rol'
                      : 'El rol Administrador no se puede modificar'}
                  </div>
                ) : (
                  <select
                    id="edit-member-role"
                    data-testid="edit-role-select"
                    value={editModalData.selectedRole}
                    onChange={(e) =>
                      setEditModalData((prev) => ({
                        ...prev,
                        selectedRole: e.target.value as ManageableTeamRole,
                      }))
                    }
                    style={inputStyle}
                  >
                    {CREATABLE_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                    {editModalData.user.role === 'STAFF' && (
                      <option value="STAFF">Staff (legado)</option>
                    )}
                  </select>
                )}
              </div>

              {!isEditingSelf && !isEditingAdmin && editModalData.selectedRole === 'MONITOR' && (
                <div>
                  <label
                    htmlFor="edit-member-monitor-kind"
                    style={{ display: 'block', marginBottom: '4px', fontSize: '0.875rem', fontWeight: 600 }}
                  >
                    Tipo de monitor
                  </label>
                  <select
                    id="edit-member-monitor-kind"
                    data-testid="edit-monitor-kind-select"
                    value={editModalData.monitorKind}
                    onChange={(e) =>
                      setEditModalData((prev) => ({
                        ...prev,
                        monitorKind: e.target.value as MonitorKind,
                      }))
                    }
                    style={inputStyle}
                  >
                    <option value="kitchen">Cocina</option>
                    <option value="bar">Bar</option>
                  </select>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() =>
                    setEditModalData({
                      open: false,
                      displayName: '',
                      selectedRole: 'WAITER',
                      monitorKind: 'kitchen',
                      error: null,
                      submitting: false,
                    })
                  }
                  style={secondaryButtonStyle}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editModalData.submitting}
                  style={{
                    ...primaryButtonStyle,
                    cursor: editModalData.submitting ? 'not-allowed' : 'pointer',
                    opacity: editModalData.submitting ? 0.7 : 1,
                  }}
                >
                  {editModalData.submitting ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ModalConfirm Desactivar / Reactivar */}
      {confirmModalData.open && confirmModalData.user && isAdmin && (
        <ModalConfirm
          open={confirmModalData.open}
          title={
            confirmModalData.action === 'disable'
              ? '¿Desactivar usuario?'
              : '¿Reactivar usuario?'
          }
          current={{
            label: 'Estado actual',
            value: confirmModalData.user.status,
          }}
          proposed={{
            label: 'Nuevo estado',
            value: confirmModalData.action === 'disable' ? 'DISABLED' : 'ACTIVE',
          }}
          impacts={[
            {
              label: 'Acceso',
              value:
                confirmModalData.action === 'disable'
                  ? 'El usuario no podrá iniciar sesión y sus tokens se revocarán.'
                  : 'El usuario podrá volver a ingresar al sistema de inmediato.',
            },
          ]}
          approveLabel={confirmModalData.action === 'disable' ? 'Desactivar' : 'Reactivar'}
          rejectLabel="Cancelar"
          onApprove={handleToggleActive}
          onReject={() => setConfirmModalData({ open: false, action: 'disable' })}
        />
      )}

      {/* Modal Restablecer Contraseña */}
      {resetModalData.open && resetModalData.user && isAdmin && (
        <div role="dialog" aria-modal="true" aria-labelledby="reset-password-title" style={modalBackdropStyle}>
          <div style={{ ...modalCardStyle, maxWidth: '440px' }}>
            <h3
              id="reset-password-title"
              style={{
                margin: '0 0 8px 0',
                fontSize: '1.25rem',
                fontFamily: 'var(--bento-font-heading)',
                color: 'var(--bento-text-strong)',
              }}
            >
              Restablecer contraseña
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '0.875rem', color: 'var(--bento-text-muted)' }}>
              Asigna una nueva contraseña temporal para {resetModalData.user.displayName}.
            </p>

            {resetModalData.error && (
              <div role="alert" style={alertErrorStyle}>
                {resetModalData.error}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label htmlFor="reset-password-input" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                Nueva contraseña
              </label>
              <input
                id="reset-password-input"
                type="text"
                value={resetModalData.customPassword}
                onChange={(e) =>
                  setResetModalData((prev) => ({
                    ...prev,
                    customPassword: e.target.value,
                    error: null,
                  }))
                }
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() =>
                  setResetModalData((prev) => ({
                    ...prev,
                    customPassword: generatePassword(),
                    error: null,
                  }))
                }
                style={{
                  alignSelf: 'flex-start',
                  background: 'none',
                  border: 'none',
                  color: 'var(--bento-primary)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                  marginTop: '4px',
                }}
              >
                Regenerar contraseña
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => setResetModalData({ open: false, customPassword: '', error: null })}
                style={secondaryButtonStyle}
              >
                Cancelar
              </button>
              <button type="button" onClick={handleResetPassword} style={primaryButtonStyle}>
                Restablecer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AjustesPage() {
  return <AjustesView />;
}
