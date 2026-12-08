import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { Alert, ConfirmDialog, Empty, Field, Modal, Spinner, TextInput, Toast } from '../../components/ui.jsx';
import PatientInfoForm, { emptyProfile, formToProfile, profileToForm } from '../../components/PatientInfoForm.jsx';
import { fmtDateTimeFromIso, todayManila } from '../../lib/format.js';
import {
  ADULT_RELATIONSHIPS, CARE_NEEDS, CHILD_RELATIONSHIPS, careNeedLabel, isMinorOn, relationshipLabel,
} from '../../lib/family.js';

const CHILD_LETTER = ['grandparent', 'sibling', 'other relative'];

function DependentModal({ entry, onClose, onSaved }) {
  const editing = Boolean(entry);
  const [form, setForm] = useState({
    fullName: entry?.record.fullName || '', birthDate: entry?.record.birthDate || '', sex: entry?.record.sex || '',
    relationship: entry?.guardianship?.relationship || '', careNeed: entry?.record.careNeed || '',
  });
  const [profile, setProfile] = useState(entry ? profileToForm(entry.record) : { ...emptyProfile });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (f) => (v) => setForm({ ...form, [f]: v });

  // The birth date decides which questions to ask: a child, or an adult who needs help.
  const minor = isMinorOn(form.birthDate, todayManila());
  const relationships = minor === false ? ADULT_RELATIONSHIPS : CHILD_RELATIONSHIPS;
  const relationshipValid = relationships.some(([v]) => v === form.relationship);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const body = { fullName: form.fullName, birthDate: form.birthDate, sex: form.sex || undefined, profile: formToProfile(profile) };
      const res = editing
        ? await api.put(`/family/${entry.record.id}`, body)
        : await api.post('/family', { ...body, relationship: form.relationship, careNeed: minor === false ? form.careNeed : undefined });
      onSaved(res.message);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? `Edit ${entry.record.fullName}` : 'Add a family member'} onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        {!editing && (
          <p className="muted small" style={{ marginTop: 0 }}>
            Add a child under 18, or an adult who needs you to book for them (for example an elderly parent or a family member with a disability).
            Is this person already a patient, or did another relative already add them? Ask that relative for an <strong>invite code</strong> instead, so there is only one record.
          </p>
        )}
        <div className="form-grid">
          <TextInput id="fm-name" label="Full name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} required />
          <TextInput id="fm-birth" label="Birth date" type="date" max={todayManila()} value={form.birthDate} onChange={set('birthDate')} error={errors.birthDate} required />
          <Field id="fm-sex" label="Sex" error={errors.sex}>
            <select id="fm-sex" required value={form.sex} onChange={(e) => set('sex')(e.target.value)}>
              <option value="">Select…</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
            </select>
          </Field>
          {!editing && (
            <Field id="fm-rel" label={minor === false ? 'You are their…' : "You are this child's…"} error={errors.relationship}>
              <select id="fm-rel" required value={relationshipValid ? form.relationship : ''} onChange={(e) => set('relationship')(e.target.value)}>
                <option value="">Select…</option>
                {relationships.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          )}
          {!editing && minor === false && (
            <Field id="fm-care" label="Why do they need you to book for them?" error={errors.careNeed}>
              <select id="fm-care" required value={form.careNeed} onChange={(e) => set('careNeed')(e.target.value)}>
                <option value="">Select…</option>
                {CARE_NEEDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          )}
        </div>
        <h3 className="h-small" style={{ marginTop: 16 }}>Patient information form <span className="muted small">(fields with * are required)</span></h3>
        <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="fm" required />
        {!editing && minor !== false && (
          <Alert type="info">
            On the first visit, bring <strong>your valid ID</strong> and <strong>the child&apos;s birth certificate</strong>
            {CHILD_LETTER.includes(form.relationship) ? <>, plus a <strong>signed authorization letter from a parent</strong></> : ''}.
            The clinic checks them before the child is seen, then marks you as verified. Until then you can book one visit at a time.
            A parent or guardian must come with the child to every visit.
          </Alert>
        )}
        {!editing && minor === false && (
          <Alert type="info">
            On the first visit, bring <strong>your valid ID</strong>. The clinic will ask the patient to confirm you may book for them.
            If they cannot answer for themselves, bring an <strong>authorization letter</strong> or <strong>guardianship papers</strong>.
            Until the clinic verifies you, you can book one visit at a time.
          </Alert>
        )}
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy || (!editing && !relationshipValid)}>{busy ? 'Saving…' : editing ? 'Save' : 'Add family member'}</button>
        </div>
      </form>
    </Modal>
  );
}

// Shows a new invite code for one person (a family member, or yourself).
function InviteModal({ entry, onClose }) {
  const self = entry.relation === 'self';
  const [state, setState] = useState({ busy: false, invite: null, error: '' });
  const create = async () => {
    setState({ busy: true, invite: null, error: '' });
    try {
      const res = await api.post(`/family/${entry.record.id}/invite`, {});
      setState({ busy: false, invite: res.data, error: '' });
    } catch (err) {
      setState({ busy: false, invite: null, error: err.message });
    }
  };
  return (
    <Modal title={self ? 'Let a family member book for you' : `Invite another relative for ${entry.record.fullName}`} onClose={onClose}>
      <p className="muted small" style={{ marginTop: 0 }}>
        {self
          ? 'Give this code to the person who will book for you (for example your son or daughter). They enter it under My family > Join with a code. You can remove them at any time.'
          : `Give this code to the other parent or relative. They enter it under My family > Join with a code, and can then book for ${entry.record.fullName.split(' ')[0]} too, with the same record and history.`}
        {' '}The code works once and expires in 7 days. Only share it with someone you trust.
      </p>
      {state.invite ? (
        <div className="stack" style={{ alignItems: 'center' }}>
          <div className="invite-code" aria-label="Invite code">{state.invite.code}</div>
          <span className="muted small">Expires {fmtDateTimeFromIso(state.invite.expiresAt)}</span>
        </div>
      ) : (
        <button type="button" className="btn" onClick={create} disabled={state.busy}>{state.busy ? 'Creating…' : 'Create code'}</button>
      )}
      <Alert>{state.error}</Alert>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

function JoinModal({ onClose, onJoined }) {
  const [form, setForm] = useState({ code: '', relationship: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const all = [...CHILD_RELATIONSHIPS, ...ADULT_RELATIONSHIPS.filter(([v]) => !CHILD_RELATIONSHIPS.some(([c]) => c === v))];
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const res = await api.post('/family/join', form);
      onJoined(res.message);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Join with an invite code" onClose={onClose}>
      <form onSubmit={submit} noValidate className="stack">
        <p className="muted small" style={{ marginTop: 0 }}>A relative who already books for this person (or the person themselves) creates the code under My family.</p>
        <TextInput id="jn-code" label="Invite code" placeholder="ABCD-EFGH" autoComplete="off" value={form.code}
          onChange={(v) => setForm({ ...form, code: v.toUpperCase() })} error={errors.code} required />
        <Field id="jn-rel" label="You are their…" error={errors.relationship}>
          <select id="jn-rel" required value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })}>
            <option value="">Select…</option>
            {all.map(([value, label]) => <option key={value} value={value}>{label.replace(/ \(needs a parent’s letter\)$/, '')}</option>)}
          </select>
        </Field>
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy || !form.code.trim() || !form.relationship}>{busy ? 'Joining…' : 'Join'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Family() {
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/family')).data, []);
  const [modal, setModal] = useState(null); // 'new' | 'join' | { edit: entry } | { invite: entry } | { remove: booker }
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();
  const dependents = (data || []).filter((e) => e.relation === 'guardian');
  const self = (data || []).find((e) => e.relation === 'self');
  const done = (msg) => { setModal(null); notify(msg || 'Saved'); reload(); };

  const removeBooker = async () => {
    setBusy(true);
    try {
      const res = await api.delete(`/family/me/bookers/${modal.remove.id}`);
      done(res.message);
    } catch (err) {
      setModal(null);
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>My family</h1><p>Book for your children (under 18) and for adults who need your help, such as an elderly parent or a family member with a disability.</p></div>
        <div className="row">
          <button type="button" className="btn secondary" onClick={() => setModal('join')}>Join with a code</button>
          <button type="button" className="btn" onClick={() => setModal('new')}>+ Add family member</button>
        </div>
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <div className="card">
          {dependents.length === 0 && <Empty>No family members yet. Add one, or join with a code if a relative already added them.</Empty>}
          {dependents.map((e) => {
            const first = e.record.fullName.split(' ')[0];
            return (
              <div key={e.record.id} className="list-row">
                <div className="appt-main">
                  <div className="appt-title">{e.record.fullName}</div>
                  <div className="appt-meta">{e.age !== null ? `${e.age} years old · ` : ''}You are their {relationshipLabel(e.guardianship.relationship).toLowerCase()}</div>
                  <div style={{ marginTop: 6 }}>
                    {e.isMinor && <span className="chip minor">Minor</span>}
                    {!e.isMinor && e.record.careNeed && <span className="chip info">{careNeedLabel(e.record.careNeed)}</span>}
                    {e.guardianship.verified || !e.guardianship.needsVerification
                      ? <span className="chip ok">{e.guardianship.verified ? 'Verified by the clinic' : 'They invited you'}</span>
                      : <span className="chip info">Not yet verified by the clinic</span>}
                    {e.profileMissing.length > 0 && <span className="chip alert-chip">Patient form incomplete</span>}
                  </div>
                  {!e.guardianship.needsVerification && !e.record.identityVerifiedAt && (
                    <div className="muted small">{`Bring ${first}'s ${e.isMinor ? 'birth certificate' : 'valid ID'} on the first visit so the clinic can confirm their record.`}</div>
                  )}
                  {e.guardianship.needsVerification && (
                    <div className="muted small">
                      {e.isMinor
                        ? `Bring your ID and ${first}'s birth certificate${e.needsAuthorizationLetter ? ' plus a parent’s authorization letter' : ''} on the first visit.`
                        : `Bring your ID on the first visit; the clinic will ask ${first} to confirm.`}
                      {' '}Until the clinic verifies you, you can book one visit at a time.
                    </div>
                  )}
                  {e.profileMissing.length > 0 && <div className="muted small">Complete the patient form before booking: {e.profileMissing.map((m) => m.split(' (')[0].toLowerCase()).join(', ')}.</div>}
                  {!e.canBook && <div className="muted small">{e.cannotBookReason}</div>}
                </div>
                <div className="actions">
                  {e.canBook && e.profileMissing.length === 0 && <Link className="btn small" to="/book" state={{ recordId: e.record.id }}>Book</Link>}
                  {e.canBook && (
                    <button type="button" className={`btn small${e.profileMissing.length ? '' : ' secondary'}`} onClick={() => setModal({ edit: e })}>
                      {e.profileMissing.length ? 'Complete form' : 'Edit'}
                    </button>
                  )}
                  {e.canBook && <button type="button" className="btn small secondary" onClick={() => setModal({ invite: e })}>Invite relative</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {self && (
        <section className="card">
          <div className="card-title">
            <h2>Who can book for you</h2>
            <button type="button" className="btn secondary small" onClick={() => setModal({ invite: self })}>Invite someone</button>
          </div>
          <p className="muted small" style={{ marginTop: 0 }}>Need help booking? Let a family member book your visits from their own account. You can remove them at any time.</p>
          {(self.bookedForBy || []).length === 0 && <p className="muted">Only you can book for yourself.</p>}
          {(self.bookedForBy || []).map((b) => (
            <div key={b.id} className="list-row">
              <div className="appt-main"><div className="appt-title">{b.name}</div><div className="appt-meta">Your {relationshipLabel(b.relationship).toLowerCase()}</div></div>
              <div className="actions"><button type="button" className="btn small secondary" onClick={() => setModal({ remove: b })}>Remove</button></div>
            </div>
          ))}
        </section>
      )}

      {(modal === 'new' || modal?.edit) && <DependentModal entry={modal === 'new' ? null : modal.edit} onClose={() => setModal(null)} onSaved={done} />}
      {modal === 'join' && <JoinModal onClose={() => setModal(null)} onJoined={done} />}
      {modal?.invite && <InviteModal entry={modal.invite} onClose={() => setModal(null)} />}
      {modal?.remove && (
        <ConfirmDialog title="Remove this person?" confirmLabel="Remove" danger busy={busy}
          message={`${modal.remove.name} will no longer be able to book for you. Visits they already booked stay as they are.`}
          onCancel={() => setModal(null)} onConfirm={removeBooker} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
