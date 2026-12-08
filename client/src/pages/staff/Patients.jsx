import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { ageFrom } from '../../lib/format.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { Alert, Empty, Field, Modal, Spinner, Toast } from '../../components/ui.jsx';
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

const EMPTY_FILTERS = { search: '', account: '', age: '', source: '', verification: '', sort: 'name' };
const PAGE_SIZE = 20;

export default function Patients() {
  const navigate = useNavigate();
  const location = useLocation();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(Boolean(location.state?.register));
  const [toast, notify] = useToast();
  const { can } = useAuth();
  const { data, loading, error, reload } = useAsync(
    async () => (await api.get(`/patients${qs({ ...applied, page, pageSize: PAGE_SIZE })}`)).data,
    [applied, page],
  );

  const set = (field) => (e) => setFilters({ ...filters, [field]: e.target.value });
  const apply = (e) => { e.preventDefault(); setApplied(filters); setPage(1); };
  const clear = () => { setFilters(EMPTY_FILTERS); setApplied(EMPTY_FILTERS); setPage(1); };
  const open = (p) => navigate(`/staff/patients/${p.id}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const first = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Patients</h1><p>Patient records and information forms. Click a patient to open their record.</p></div>
        <div className="row">
          {can('patients.import') && <Link className="btn secondary" to="/staff/patients/import">Import old records</Link>}
          {can('patients.merge') && <Link className="btn secondary" to="/staff/patients/duplicates">Possible duplicates</Link>}
          <Link className="btn secondary" to="/staff/patients/qr">Sign-up QR</Link>
          <button type="button" className="btn" onClick={() => setAdding(true)}>+ Register patient</button>
        </div>
      </div>

      <form className="card filter-card" onSubmit={apply}>
        <div className="filter-bar">
          <Field id="p-search" label="Search"><input id="p-search" type="search" placeholder="Name, old chart no., mobile, email or guardian" value={filters.search} onChange={set('search')} /></Field>
          <Field id="p-age" label="Age">
            <select id="p-age" value={filters.age} onChange={set('age')}>
              <option value="">All ages</option><option value="minor">Minors (under 18)</option><option value="adult">Adults</option>
            </select>
          </Field>
          <Field id="p-account" label="Online account">
            <select id="p-account" value={filters.account} onChange={set('account')}>
              <option value="">Any</option><option value="yes">Has an account</option><option value="no">No account</option>
            </select>
          </Field>
          <Field id="p-source" label="Registered by">
            <select id="p-source" value={filters.source} onChange={set('source')}>
              <option value="">Anyone</option><option value="self">Self-registered (QR)</option>
            </select>
          </Field>
          <Field id="p-verification" label="ID check">
            <select id="p-verification" value={filters.verification} onChange={set('verification')}>
              <option value="">Any</option><option value="pending">Pending verification</option><option value="verified">Verified</option>
            </select>
          </Field>
          <Field id="p-sort" label="Sort">
            <select id="p-sort" value={filters.sort} onChange={set('sort')}>
              <option value="name">Name A–Z</option><option value="newest">Newest first</option>
            </select>
          </Field>
        </div>
        <div className="row">
          <button className="btn small" type="submit">Apply filters</button>
          <button className="btn ghost small" type="button" onClick={clear}>Clear</button>
        </div>
      </form>

      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        data.total === 0 ? <div className="card"><Empty>No patients found.</Empty></div> : (
          <>
            <div className="table-wrap">
              <table className="clickable-rows">
                <thead><tr><th>Name</th><th>Age</th><th>Mobile</th><th>Online account</th><th><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {data.items.map((p) => {
                    const age = ageFrom(p.birthDate);
                    return (
                      <tr key={p.id} tabIndex={0} onClick={() => open(p)}
                        onKeyDown={(e) => { if (e.key === 'Enter') open(p); }} aria-label={`Open ${p.fullName}`}>
                        <td className="cell-title">{p.fullName}
                          {age !== '' && Number(age) < 18 && <span className="chip minor" style={{ marginLeft: 6 }}>Minor</span>}
                          {p.selfRegistered && <span className="chip info" style={{ marginLeft: 6 }} title="Filled in by the patient through the QR form">Self-registered</span>}
                          {!p.identityVerified && <span className="chip pending" style={{ marginLeft: 6 }} title="Check a valid ID at the next visit">Pending verification</span>}</td>
                        <td data-label="Age">{age === '' ? '—' : age}</td>
                        <td data-label="Mobile">{p.phone || (p.guardianName ? `${p.guardianName} (guardian)` : '—')}</td>
                        <td data-label="Online account">{p.hasAccount ? 'Yes' : 'No'}</td>
                        <td className="row-arrow" aria-hidden="true">›</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <nav className="pager" aria-label="Pages">
              <span className="muted small">{first}–{last} of {data.total}</span>
              <div className="row">
                <button type="button" className="btn secondary small" onClick={() => setPage(page - 1)} disabled={page <= 1}>‹ Previous</button>
                <span className="small">Page {data.page} of {pages}</span>
                <button type="button" className="btn secondary small" onClick={() => setPage(page + 1)} disabled={page >= pages}>Next ›</button>
              </div>
            </nav>
          </>
        )
      )}

      {adding && <AddPatientModal onClose={() => setAdding(false)} onCreated={(r) => { setAdding(false); notify(`${r.fullName} registered`); reload(); }} />}
      <Toast toast={toast} />
    </main>
  );
}
