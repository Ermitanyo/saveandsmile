import AdminTabs from '../../components/AdminTabs.jsx';
import { useState } from 'react';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { Alert, ConfirmDialog, Field, Modal, Spinner, TextInput, MobileInput, Toast } from '../../components/ui.jsx';

function AddAccountModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ role: 'staff', name: '', email: '', phone: '', password: '', displayName: '', licenseNo: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (f) => (v) => setForm({ ...form, [f]: v });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const body = { ...form, phone: form.phone || undefined };
      if (form.role !== 'doctor') { delete body.displayName; delete body.licenseNo; }
      await api.post('/users/accounts', body);
      onSaved();
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Add account" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <Field id="ac-role" label="Role" error={errors.role}>
          <select id="ac-role" value={form.role} onChange={(e) => set('role')(e.target.value)}>
            <option value="staff">Staff (front desk)</option>
            <option value="doctor">Associate doctor</option>
          </select>
        </Field>
        <TextInput id="ac-name" label="Full name" value={form.name} onChange={set('name')} error={errors.name} required />
        {form.role === 'doctor' && (
          <>
            <TextInput id="ac-display" label="Name shown to patients" value={form.displayName} onChange={set('displayName')} error={errors.displayName} hint="e.g. Dr. Ana Cruz. Leave empty to use Dr. + full name." />
            <TextInput id="ac-license" label="PRC license number (optional)" value={form.licenseNo} onChange={set('licenseNo')} error={errors.licenseNo} />
          </>
        )}
        <TextInput id="ac-email" label="Email" type="email" value={form.email} onChange={set('email')} error={errors.email} required />
        <MobileInput id="ac-phone" label="Mobile number (optional)" value={form.phone} onChange={set('phone')} error={errors.phone} />
        <TextInput id="ac-pass" label="Temporary password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')}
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

function DoctorProfileModal({ account, onClose, onSaved }) {
  const p = account.doctorProfile;
  const [form, setForm] = useState({ displayName: p.displayName, licenseNo: p.licenseNo || '', isActive: p.isActive });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await api.put(`/users/${account.id}/doctor-profile`, { ...form, licenseNo: form.licenseNo || undefined });
      onSaved();
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Doctor profile: ${account.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <TextInput id="dp-display" label="Name shown to patients" value={form.displayName} onChange={(v) => setForm({ ...form, displayName: v })} error={errors.displayName} required />
        <TextInput id="dp-license" label="PRC license number (optional)" value={form.licenseNo} onChange={(v) => setForm({ ...form, licenseNo: v })} error={errors.licenseNo} />
        <label className="check">
          <input type="checkbox" checked={form.isActive} disabled={p.isLeadDoctor} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          Patients can book this doctor
        </label>
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

const roleLabel = (a) => (a.role === 'doctor' ? (a.doctorProfile?.isLeadDoctor ? 'Lead doctor' : 'Associate doctor') : 'Staff');

export default function Accounts() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/users/accounts')).data, []);
  const [adding, setAdding] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();

  const setActive = async () => {
    setBusy(true);
    try {
      await api.patch(`/users/${target.id}/status`, { isActive: !target.isActive });
      notify(target.isActive ? 'Account deactivated' : 'Account activated');
      reload();
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      setTarget(null);
      setBusy(false);
    }
  };

  return (
    <main className="container page stack">
      <AdminTabs />
      <div className="page-header">
        <div><h1>Staff accounts</h1><p>Only the lead doctor can add or deactivate accounts. Staff cannot change services, the fee, hours or accounts.</p></div>
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add account</button>
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td className="cell-title">{a.name}{a.doctorProfile && <div className="muted small">{a.doctorProfile.displayName}{!a.doctorProfile.isActive && ' · not bookable'}</div>}</td>
                  <td data-label="Email">{a.email}</td>
                  <td data-label="Role">{roleLabel(a)}</td>
                  <td data-label="Status"><span className={`status ${a.isActive ? 'confirmed' : 'cancelled'}`}>{a.isActive ? 'Active' : 'Deactivated'}</span></td>
                  <td className="actions">
                    {a.doctorProfile && <button type="button" className="btn secondary small" onClick={() => setEditingDoctor(a)}>Doctor profile</button>}
                    {a.id === user.id || a.doctorProfile?.isLeadDoctor ? <span className="muted small">{a.id === user.id ? 'This is you' : ''}</span> : (
                      <button type="button" className="btn secondary small" onClick={() => setTarget(a)}>{a.isActive ? 'Deactivate' : 'Activate'}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddAccountModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); notify('Account created'); reload(); }} />}
      {editingDoctor && <DoctorProfileModal account={editingDoctor} onClose={() => setEditingDoctor(null)} onSaved={() => { setEditingDoctor(null); notify('Doctor profile saved'); reload(); }} />}
      {target && (
        <ConfirmDialog title={`${target.isActive ? 'Deactivate' : 'Activate'} account?`}
          message={target.isActive ? `${target.name} will no longer be able to log in.` : `${target.name} will be able to log in again.`}
          confirmLabel={target.isActive ? 'Deactivate' : 'Activate'} danger={target.isActive} busy={busy} onCancel={() => setTarget(null)} onConfirm={setActive} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
