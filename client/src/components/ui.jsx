import { useEffect, useRef } from 'react';
import { STATUS_LABELS } from '../lib/format.js';

export const Spinner = ({ label = 'Loading…' }) => (
  <div role="status" aria-live="polite">
    <div className="spinner" aria-hidden="true" />
    <span className="sr-only">{label}</span>
  </div>
);

export const Alert = ({ type = 'error', children }) =>
  children ? <div className={`alert ${type}`} role={type === 'error' ? 'alert' : 'status'}>{children}</div> : null;

export const Empty = ({ children }) => <div className="empty">{children}</div>;

export const StatusBadge = ({ status }) => (
  <span className={`status ${status}`}>{STATUS_LABELS[status] || status}</span>
);

// A labelled form field. `error` is shown under the input and linked for screen readers.
// `required` adds a red * after the label (screen readers hear "required" from the input itself).
export function Field({ id, label, error, hint, required, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && <span className="req-mark" aria-hidden="true"> *</span>}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
      {error && <span className="error" id={`${id}-error`} role="alert">{error}</span>}
    </div>
  );
}

export function TextInput({ id, label, error, hint, value, onChange, type = 'text', required, ...rest }) {
  return (
    <Field id={id} label={label} error={error} hint={hint} required={required}>
      <input
        id={id} type={type} value={value ?? ''} required={required}
        aria-invalid={error ? 'true' : 'false'} aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)} {...rest}
      />
    </Field>
  );
}

// Philippine mobile number: 11 digits starting with 09 (e.g. 09171234567). Only digits can be typed.
export function MobileInput({ hint = 'e.g. 09171234567', onChange, ...rest }) {
  return (
    <TextInput
      type="tel" inputMode="numeric" autoComplete="tel" maxLength={11} pattern="09[0-9]{9}" placeholder="09XXXXXXXXX"
      title="11 digits starting with 09" hint={hint} onChange={(v) => onChange(v.replace(/\D/g, '').slice(0, 11))} {...rest}
    />
  );
}

// Modal dialog: closes with Escape, traps nothing fancy but moves focus into the dialog.
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="card-title"><h2>{title}</h2></div>
        {children}
      </div>
    </div>
  );
}

// Confirmation dialog for important or destructive actions.
export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, busy = false, disabled = false, onConfirm, onCancel, children }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p>{message}</p>
      {children}
      <div className="modal-actions">
        <button type="button" className="btn secondary" onClick={onCancel} disabled={busy}>Go back</button>
        <button type="button" className={`btn${danger ? ' danger' : ''}`} onClick={onConfirm} disabled={busy || disabled}>
          {busy ? 'Please wait…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Toast({ toast }) {
  if (!toast) return null;
  return <div className={`toast${toast.type === 'error' ? ' error' : ''}`} role="status">{toast.message}</div>;
}
