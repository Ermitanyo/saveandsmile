import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { ageFrom } from '../../lib/format.js';
import { Alert, Empty, Modal, Spinner, Toast } from '../../components/ui.jsx';
import PatientInfoForm, { emptyProfile, formToProfile } from '../../components/PatientInfoForm.jsx';
import PatientIdentityFields, { emptyIdentity, formToIdentity } from '../../components/PatientIdentityFields.jsx';

function AddPatientModal({ onClose, onCreated }) {
  const [identity, setIdentity] = useState({ ...emptyIdentity });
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
      const res = await api.post('/patients', { ...formToIdentity(identity), profile: formToProfile(profile) });
      onCreated(res.data);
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
        <PatientIdentityFields value={identity} onChange={setIdentity} errors={errors} idPrefix="np" />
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
  const { data, loading, error, reload } = useAsync(async () => (await api.get(`/patients${qs({ search: applied })}`)).data, [applied]);

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Patients</h1><p>Patient records and information forms. Patients can also fill in the form themselves with the sign-up QR.</p></div>
        <div className="row">
          <Link className="btn secondary" to="/staff/patients/qr">Sign-up QR</Link>
          <button type="button" className="btn" onClick={() => setAdding(true)}>+ Register patient</button>
        </div>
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
              <thead><tr><th>Name</th><th>Age</th><th>Mobile</th><th>Online account</th><th>Actions</th></tr></thead>
              <tbody>
                {data.map((p) => {
                  const age = ageFrom(p.birthDate);
                  return (
                    <tr key={p.id}>
                      <td className="cell-title"><Link to={`/staff/patients/${p.id}`}>{p.fullName}</Link>
                        {age !== '' && Number(age) < 18 && <span className="chip minor" style={{ marginLeft: 6 }}>Minor</span>}
                        {p.selfRegistered && <span className="chip info" style={{ marginLeft: 6 }} title="Filled in by the patient through the QR form">Self-registered</span>}</td>
                      <td data-label="Age">{age === '' ? '—' : age}</td>
                      <td data-label="Mobile">{p.phone || (p.guardianName ? `${p.guardianName} (guardian)` : '—')}</td>
                      <td data-label="Online account">{p.hasAccount ? 'Yes' : 'No'}</td>
                      <td className="actions">
                        <Link className="btn secondary small" to={`/staff/patients/${p.id}`}>View / edit</Link>
                        <button type="button" className="btn small" onClick={() => navigate('/staff/appointments', { state: { bookFor: p } })}>Book</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {adding && <AddPatientModal onClose={() => setAdding(false)} onCreated={(r) => { setAdding(false); notify(`${r.fullName} registered`); reload(); }} />}
      <Toast toast={toast} />
    </main>
  );
}
