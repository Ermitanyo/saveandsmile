import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { Alert, Empty, Modal, Spinner, TextInput, Toast } from '../../components/ui.jsx';
import PatientInfoForm, { emptyProfile, formToProfile } from '../../components/PatientInfoForm.jsx';

function AddPatientModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [profile, setProfile] = useState({ ...emptyProfile });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const res = await api.post('/users/patients', { ...form, email: form.email || undefined, profile: formToProfile(profile) });
      onCreated(res.data.user);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Register a patient" onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        <div className="form-grid">
          <TextInput id="np-name" label="Full name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} error={errors.name} required />
          <TextInput id="np-phone" label="Mobile number" type="tel" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} error={errors.phone} required />
          <TextInput id="np-email" label="Email (optional)" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} error={errors.email} />
        </div>
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 600, margin: '6px 0 12px' }}>Patient information form (optional)</summary>
          <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="np" />
        </details>
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Register patient'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Patients() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [adding, setAdding] = useState(false);
  const [toast, notify] = useToast();
  const { data, loading, error, reload } = useAsync(async () => (await api.get(`/users/patients${qs({ search: applied })}`)).data, [applied]);

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Patients</h1><p>Patient records and contact details.</p></div>
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Register patient</button>
      </div>

      <form className="card row" onSubmit={(e) => { e.preventDefault(); setApplied(search); }}>
        <label htmlFor="p-search" className="sr-only">Search patients</label>
        <input id="p-search" type="search" style={{ flex: 1, minWidth: 200 }} placeholder="Search by name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn" type="submit">Search</button>
      </form>

      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        data.length === 0 ? <div className="card"><Empty>No patients found.</Empty></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Mobile</th><th>Email</th><th>Online account</th><th>Actions</th></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id}>
                    <td><Link to={`/staff/patients/${p.id}`}>{p.name}</Link></td>
                    <td>{p.phone || '—'}</td>
                    <td>{p.email || '—'}</td>
                    <td>{p.hasAccount ? 'Yes' : 'No (walk-in)'}</td>
                    <td className="actions">
                      <Link className="btn secondary small" to={`/staff/patients/${p.id}`}>View / edit</Link>
                      <button type="button" className="btn small" onClick={() => navigate('/staff/appointments', { state: { bookFor: { id: p.id, name: p.name, phone: p.phone } } })}>Book</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {adding && <AddPatientModal onClose={() => setAdding(false)} onCreated={(u) => { setAdding(false); notify(`${u.name} registered`); reload(); }} />}
      <Toast toast={toast} />
    </main>
  );
}
