import { useState } from 'react';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { Alert, ConfirmDialog, Modal, Spinner, TextInput, Toast } from '../../components/ui.jsx';

function AddStaffModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      await api.post('/users/staff', { ...form, phone: form.phone || undefined });
      onSaved();
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Add staff account" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <TextInput id="st-name" label="Full name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} error={errors.name} required />
        <TextInput id="st-email" label="Email" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} error={errors.email} required />
        <TextInput id="st-phone" label="Mobile number (optional)" type="tel" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} error={errors.phone} />
        <TextInput id="st-pass" label="Temporary password" type="password" autoComplete="new-password" value={form.password} onChange={(v) => setForm({ ...form, password: v })}
          error={errors.password} hint="At least 8 characters with a letter and a number. Share it privately." required />
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Create account'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function StaffAccounts() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/users/staff')).data, []);
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();

  const setActive = async () => {
    setBusy(true);
    try {
      await api.patch(`/users/${target.id}/status`, { isActive: !target.isActive });
      notify(target.isActive ? 'Account deactivated' : 'Account activated');
      setTarget(null);
      reload();
    } catch (e) {
      notify(e.message, 'error');
      setTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Staff accounts</h1><p>People who can manage appointments. Staff cannot change services, hours or accounts.</p></div>
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add staff</button>
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td><td>{s.email}</td>
                  <td>{s.role === 'admin' ? 'Administrator' : 'Staff'}</td>
                  <td><span className={`status ${s.isActive ? 'confirmed' : 'cancelled'}`}>{s.isActive ? 'Active' : 'Deactivated'}</span></td>
                  <td>{s.id === user.id ? <span className="muted small">This is you</span> : (
                    <button type="button" className="btn secondary small" onClick={() => setTarget(s)}>{s.isActive ? 'Deactivate' : 'Activate'}</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddStaffModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); notify('Staff account created'); reload(); }} />}
      {target && (
        <ConfirmDialog title={`${target.isActive ? 'Deactivate' : 'Activate'} account?`}
          message={target.isActive ? `${target.name} will no longer be able to log in.` : `${target.name} will be able to log in again.`}
          confirmLabel={target.isActive ? 'Deactivate' : 'Activate'} danger={target.isActive} busy={busy} onCancel={() => setTarget(null)} onConfirm={setActive} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
