import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { Alert, Empty, Field, Modal, Spinner, TextInput, Toast } from '../../components/ui.jsx';
import PatientInfoForm, { emptyProfile, formToProfile, profileToForm } from '../../components/PatientInfoForm.jsx';
import { todayManila } from '../../lib/format.js';

// Your relationship TO THE CHILD. Relatives who are not the parent or legal guardian bring a
// signed authorization letter from a parent on the first visit.
const RELATIONSHIPS = [
  ['mother', 'Mother'], ['father', 'Father'], ['legal guardian', 'Legal guardian (with papers)'],
  ['grandparent', 'Grandparent (needs a parent’s letter)'], ['sibling', 'Older brother or sister, 18+ (needs a parent’s letter)'],
  ['other relative', 'Other relative (needs a parent’s letter)'],
];

function DependentModal({ entry, onClose, onSaved }) {
  const editing = Boolean(entry);
  const [form, setForm] = useState({
    fullName: entry?.record.fullName || '', birthDate: entry?.record.birthDate || '', sex: entry?.record.sex || '',
    relationship: entry?.guardianship?.relationship || 'mother',
  });
  const [profile, setProfile] = useState(entry ? profileToForm(entry.record) : { ...emptyProfile });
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
      const body = { fullName: form.fullName, birthDate: form.birthDate, sex: form.sex || undefined, profile: formToProfile(profile) };
      const res = editing
        ? await api.put(`/family/${entry.record.id}`, body)
        : await api.post('/family', { ...body, relationship: form.relationship });
      onSaved(res.message);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? `Edit ${entry.record.fullName}` : 'Add a family member (under 18)'} onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        <div className="form-grid">
          <TextInput id="fm-name" label="Full name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} required />
          <TextInput id="fm-birth" label="Birth date" type="date" max={todayManila()} value={form.birthDate} onChange={set('birthDate')} error={errors.birthDate} required />
          <Field id="fm-sex" label="Sex" error={errors.sex}>
            <select id="fm-sex" required value={form.sex} onChange={(e) => set('sex')(e.target.value)}>
              <option value="">Select…</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
            </select>
          </Field>
          {!editing && (
            <Field id="fm-rel" label="You are this child's…" error={errors.relationship}>
              <select id="fm-rel" required value={form.relationship} onChange={(e) => set('relationship')(e.target.value)}>
                {RELATIONSHIPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          )}
        </div>
        {!editing && (
          <p className="muted small">Only children under 18 can be added here. Adding an adult, for example your mother or father? They need their own account (the clinic can register them at the front desk).</p>
        )}
        <h3 className="h-small" style={{ marginTop: 16 }}>Patient information form <span className="muted small">(fields with * are required)</span></h3>
        <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="fm" required />
        {!editing && (
          <Alert type="info">
            On the first visit, bring <strong>your valid ID</strong> and <strong>the child&apos;s birth certificate</strong>
            {['grandparent', 'sibling', 'other relative'].includes(form.relationship) ? <>, plus a <strong>signed authorization letter from a parent</strong></> : ''}.
            The clinic checks them before the child is seen, then marks you as verified. Until then you can book one visit at a time.
            A parent or guardian must come with the child to every visit.
          </Alert>
        )}
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save' : 'Add family member'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Family() {
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/family')).data, []);
  const [modal, setModal] = useState(null); // 'new' | entry
  const [toast, notify] = useToast();
  const dependents = (data || []).filter((e) => e.relation === 'guardian');

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>My family</h1><p>Book appointments for your children (under 18). Children do not get their own login.</p></div>
        <button type="button" className="btn" onClick={() => setModal('new')}>+ Add family member</button>
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <div className="card">
          {dependents.length === 0 && <Empty>No family members yet. Add a child to book appointments for them.</Empty>}
          {dependents.map((e) => (
            <div key={e.record.id} className="list-row">
              <div className="appt-main">
                <div className="appt-title">{e.record.fullName}</div>
                <div className="appt-meta">{e.age !== null ? `${e.age} years old · ` : ''}You are their {e.guardianship.relationship}</div>
                <div style={{ marginTop: 6 }}>
                  {e.isMinor && <span className="chip minor">Minor</span>}
                  {e.guardianship.verified ? <span className="chip ok">Verified by the clinic</span> : <span className="chip info">Not yet verified by the clinic</span>}
                  {e.profileMissing.length > 0 && <span className="chip alert-chip">Patient form incomplete</span>}
                </div>
                {!e.guardianship.verified && (
                  <div className="muted small">
                    Bring your ID and {e.record.fullName.split(' ')[0]}&apos;s birth certificate{e.needsAuthorizationLetter ? ' plus a parent’s authorization letter' : ''} on the first visit. Until the clinic verifies you, you can book one visit at a time.
                  </div>
                )}
                {e.profileMissing.length > 0 && <div className="muted small">Complete the patient form before booking: {e.profileMissing.map((m) => m.split(' (')[0].toLowerCase()).join(', ')}.</div>}
                {!e.canBook && <div className="muted small">{e.cannotBookReason}</div>}
              </div>
              <div className="actions">
                {e.canBook && e.profileMissing.length === 0 && <Link className="btn small" to="/book" state={{ recordId: e.record.id }}>Book</Link>}
                {e.canBook && (
                  <button type="button" className={`btn small${e.profileMissing.length ? '' : ' secondary'}`} onClick={() => setModal(e)}>
                    {e.profileMissing.length ? 'Complete form' : 'Edit'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {modal && (
        <DependentModal entry={modal === 'new' ? null : modal} onClose={() => setModal(null)}
          onSaved={(msg) => { setModal(null); notify(msg || 'Saved'); reload(); }} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
