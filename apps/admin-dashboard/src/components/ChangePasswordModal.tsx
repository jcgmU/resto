"use client";
import React, { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Modal } from '@packages/ui-components/modal';
import { changePassword } from '../lib/api/team';
import { logout } from '../lib/auth';

export interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
  onReenter?: () => void;
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: '6px',
  fontSize: '0.875rem',
  fontWeight: 600,
  color: 'var(--bento-text-strong)',
  fontFamily: 'var(--bento-font-body)',
};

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

const alertErrorStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--bento-inner-radius)',
  backgroundColor: 'var(--bento-status-occupied-bg)',
  border: '1px solid var(--bento-note-item-border)',
  color: 'var(--bento-status-occupied-text)',
  fontSize: '0.875rem',
  fontFamily: 'var(--bento-font-body)',
};

const successMessageStyle: React.CSSProperties = {
  margin: 0,
  fontSize: '0.9375rem',
  lineHeight: 1.5,
  color: 'var(--bento-text-strong)',
  fontFamily: 'var(--bento-font-body)',
};

const reenterButtonStyle: React.CSSProperties = {
  minHeight: 'var(--bento-touch-target)',
  padding: '0 20px',
  border: 'none',
  borderRadius: 'var(--bento-pill-radius)',
  fontFamily: 'var(--bento-font-body)',
  fontSize: '0.875rem',
  fontWeight: 600,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  backgroundColor: 'var(--bento-primary)',
  color: 'var(--bento-card-bg-solid)',
};

export function ChangePasswordModal({ open, onClose, onReenter }: ChangePasswordModalProps) {
  const router = useRouter();
  const baseId = useId();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);

  const submittingRef = useRef(false);
  const reenterButtonRef = useRef<HTMLButtonElement | null>(null);

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setSubmitting(false);
    setSucceeded(false);
    submittingRef.current = false;
  };

  useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open]);

  useEffect(() => {
    if (open && succeeded) {
      reenterButtonRef.current?.focus();
    }
  }, [open, succeeded]);

  const handleReenter = () => {
    if (onReenter) {
      onReenter();
    } else {
      logout();
      router.replace('/login');
    }
    resetForm();
    onClose();
  };

  const handleModalClose = () => {
    if (submittingRef.current || submitting) {
      return;
    }
    if (succeeded) {
      handleReenter();
      return;
    }
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submittingRef.current || submitting || succeeded) {
      return;
    }

    setError(null);
    if (!currentPassword || !newPassword) {
      setError('Ingresa la contraseña actual y la nueva');
      return;
    }
    if (newPassword.length < 8) {
      setError('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las nuevas contraseñas no coinciden');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await changePassword({
        currentPassword,
        newPassword,
      });
      setSucceeded(true);
    } catch (err: any) {
      setError(err?.message || 'Error al cambiar la contraseña');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const currentId = `${baseId}-current-password`;
  const newId = `${baseId}-new-password`;
  const confirmId = `${baseId}-confirm-password`;

  return (
    <Modal
      open={open}
      title="Cambiar contraseña"
      onClose={handleModalClose}
      dismissOnOutside={false}
      maxWidth="460px"
      onSubmit={succeeded ? undefined : handleSubmit}
      primaryLabel={succeeded ? undefined : 'Actualizar contraseña'}
      primaryLoading={submitting}
      primaryLoadingLabel="Actualizando..."
      primaryDisabled={submitting}
      cancelLabel="Cancelar"
      footer={
        succeeded ? (
          <button
            ref={reenterButtonRef}
            type="button"
            data-component="button"
            data-variant="primary"
            onClick={handleReenter}
            style={reenterButtonStyle}
          >
            Entrar de nuevo
          </button>
        ) : undefined
      }
    >
      {succeeded ? (
        <p role="status" style={successMessageStyle}>
          Contraseña actualizada. Vuelve a entrar con la nueva.
        </p>
      ) : (
        <>
          {error ? (
            <div role="alert" style={alertErrorStyle}>
              {error}
            </div>
          ) : null}

          <div>
            <label htmlFor={currentId} style={labelStyle}>
              Contraseña actual
            </label>
            <input
              id={currentId}
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Tu contraseña actual"
              disabled={submitting}
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor={newId} style={labelStyle}>
              Nueva contraseña (mínimo 8 caracteres)
            </label>
            <input
              id={newId}
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nueva contraseña segura"
              disabled={submitting}
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor={confirmId} style={labelStyle}>
              Confirmar nueva contraseña
            </label>
            <input
              id={confirmId}
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la nueva contraseña"
              disabled={submitting}
              style={inputStyle}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
