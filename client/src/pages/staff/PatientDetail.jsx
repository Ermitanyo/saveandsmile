import { useEffect, useState } from 'react';
import { DateTile } from '../../components/AppointmentRow.jsx';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../services/api.js';
import { fmtDate, fmtTime, todayManila } from '../../lib/format.js';
import { Alert, ConfirmDialog, Field, Spinner, StatusBadge } from '../../components/ui.jsx';
import PatientInfoForm, { formToProfile, profileToForm } from '../../components/PatientInfoForm.jsx';
import PatientIdentityFields, { formToIdentity, identityToForm } from '../../components/PatientIdentityFields.jsx';
import GuardiansCard from '../../components/GuardiansCard.jsx';
import PatientRecordView from '../../components/PatientRecordView.jsx';
import { useToast } from '../../hooks/useToast.js';
import { Toast } from '../../components/ui.jsx';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { SOURCE_LABELS } from '../../lib/policy.js';
import { CARE_NEEDS, careNeedLabel } from '../../lib/family.js';

const UPCOMING = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress'];
const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// One line of the appointment history.
function HistoryRow({ a }) {
  return (
    <div className="appt">
      <DateTile date={a.date} />
      <div className="appt-main">
        <div className="appt-title">{a.service}</div>
        <div className="appt-meta">{fmtDate(a.date, { year: 'numeric', month: 'short', day: 'numeric' })} · {fmtTime(a.startTime)} · {a.doctorName}</div>
        {a.notes && <div className="appt-meta">“{a.notes}”</div>}
        <div>
          {a.source && a.source !== 'online' && <span className="chip info">{SOURCE_LABELS[a.source]}</span>}
          {a.status === 'no_show' && a.strikeWaived && <span className="chip muted-chip">Excused: {String(a.strikeWaivedReason || '').split(':')[0]}</span>}
          {a.status === 'no_show' && a.noShowBy === 'system' && <span className="chip muted-chip">Auto no-show at closing</span>}
        </div>
      </div>
      <div className="appt-side"><StatusBadge status={a.status} /></div>
    </div>
  );
}

// A patient's file: summary on top, then tabs for the record, appointments and guardians.
export default function PatientDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [profile, setProfile] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('record');
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [toast, notify] = useToast();
  const { can } = useAuth();

  const load = () => api.get(`/patients/${id}`).then((res) => {
    setData(res.data);
    setIdentity(identityToForm(res.data.record));
    setProfile(profileToForm(res.data.record));
  }).catch((e) => setMessage(e.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const res = await api.put(`/patients/${id}`, { ...formToIdentity(identity), profile: formToProfile(profile) });
      setData({ ...data, record: res.data });
      setIdentity(identityToForm(res.data));
      setProfile(profileToForm(res.data));
      setEditing(false);
      notify('Patient record saved');
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data || !identity) return <main className="container page">{message ? <Alert>{message}</Alert> : <Spinner />}</main>;
  const { record } = data;
  const startEdit = () => { setMessage(''); setEditing(true); };
  const cancelEdit = () => {
    setIdentity(identityToForm(record)); setProfile(profileToForm(record)); setErrors({}); setMessage(''); setEditing(false);
  };

  const today = todayManila();
  const upcoming = data.appointments.filter((a) => UPCOMING.includes(a.status) && a.date >= today)
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const past = data.appointments.filter((a) => !upcoming.includes(a));
  const completed = data.appointments.filter((a) => a.status === 'completed');
  const lastVisit = completed[0];
  const strikes = data.strikes ? data.strikes.strikes : 0;

  const verifyIdentity = async () => {
    setBusy(true);
    try {
      await api.post(`/patients/${id}/verify-identity`);
      setVerifyOpen(false);
      notify('Identity verified');
      load();
    } catch (e) {
      setMessage(e.message);
      setVerifyOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const tabBtn = (key, label) => (
    <button type="button" role="tab" className={`tab${tab === key ? ' active' : ''}`} aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
  );

  return (
    <main className="container page stack">
      <p className="small"><Link to="/staff/patients">← All patients</Link></p>

      {verifyOpen && (
        <ConfirmDialog
          title="Verify identity?"
          message={`You saw a valid ID (or birth certificate for a child) for ${record.fullName}, and the name and birth date match this record.`}
          confirmLabel="Yes, verified" busy={busy}
          onCancel={() => setVerifyOpen(false)} onConfirm={verifyIdentity}
        />
      )}
      <section className="card patient-head">
        <span className="avatar big" aria-hidden="true">{initials(record.fullName)}</span>
        <div className="patient-head-main">
          <h1>{record.fullName}</h1>
          <div className="patient-head-chips">
            {data.isMinor && <span className="chip minor">Minor</span>}
            {!data.isMinor && record.dependentAdult && <span className="chip info">Needs help booking{record.careNeed ? `: ${careNeedLabel(record.careNeed).split(' (')[0].toLowerCase()}` : ''}</span>}
            <span className={`chip ${data.hasAccount ? 'ok' : 'muted-chip'}`}>{data.hasAccount ? 'Has an online account' : 'No online account'}</span>
            {record.identityVerifiedAt
              ? <span className="chip ok" title={`Verified ${new Date(record.identityVerifiedAt).toLocaleDateString('en-PH')}`}>ID verified</span>
              : <span className="chip pending" title="Made online. Check a valid ID at the next visit.">Pending verification</span>}
            {record.legacyNo && <span className="chip muted-chip">Old chart no. {record.legacyNo}</span>}
            {!record.identityVerifiedAt && can('patients.edit') && (
              <button type="button" className="btn small ghost" onClick={() => setVerifyOpen(true)}>Verify identity</button>
            )}
            {strikes > 0 && <span className="chip alert-chip">{strikes} missed visit{strikes === 1 ? '' : 's'}</span>}
            {(record.allergyFood || record.allergyDrug) && <span className="chip alert-chip">Allergies</span>}
          </div>
          <p className="muted small">
            {data.age !== null ? `${data.age} years old` : 'Age not set'}
            {record.sex ? ` · ${record.sex[0].toUpperCase()}${record.sex.slice(1)}` : ''}
            {record.phone && <> · <a href={`tel:${record.phone}`}>{record.phone}</a></>}
            {record.email ? ` · ${record.email}` : ''}
          </p>
        </div>
        <dl className="patient-stats">
          <div><dt>Visits completed</dt><dd>{completed.length}</dd></div>
          <div><dt>Upcoming</dt><dd>{upcoming.length}</dd></div>
          <div><dt>Last visit</dt><dd className="small-dd">{lastVisit ? fmtDate(lastVisit.date, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</dd></div>
        </dl>
      </section>

      <div className="tabs" role="tablist" aria-label="Patient sections">
        {tabBtn('record', 'Patient record')}
        {tabBtn('appointments', `Appointments (${data.appointments.length})`)}
        {tabBtn('guardians', `${data.isMinor ? 'Guardians' : 'Family'} (${data.guardians.length})`)}
      </div>

      {tab === 'record' && (
        <section className="card">
          <div className="row between record-toolbar">
            <h2 className="h-small" style={{ margin: 0 }}>{editing ? 'Editing patient record' : 'Patient record'}</h2>
            {!editing && <button type="button" className="btn secondary" onClick={startEdit}>Edit</button>}
          </div>
          {!editing && <PatientRecordView record={record} isMinor={data.isMinor} />}
          {editing && (
            <form onSubmit={submit} noValidate>
              <PatientIdentityFields value={identity} onChange={setIdentity} errors={errors} idPrefix="pd" />
              <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="pd" />
              <Alert>{message}</Alert>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn secondary" onClick={cancelEdit} disabled={busy}>Cancel</button>
                <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          )}
        </section>
      )}

      {tab === 'record' && can('patients.merge') && (data.isMinor === false || data.age === null) && (
        <OnlineAccountCard record={record} onChanged={load} notify={notify} />
      )}

      {tab === 'record' && data.strikes && (strikes > 0 || record.onlineBookingOverride) && (
        <MissedVisits patientId={record.id} strikes={data.strikes} override={record.onlineBookingOverride}
          canDecide={can('payments.waive')} onChanged={load} notify={notify} />
      )}

      {tab === 'appointments' && (
        <>
          <section className="card">
            <div className="card-title"><h2>Upcoming</h2></div>
            {upcoming.length === 0 && <p className="muted">No upcoming appointments. To book one, use Appointments → + New booking.</p>}
            {upcoming.map((a) => <HistoryRow key={a.id} a={a} />)}
          </section>
          <section className="card">
            <div className="card-title"><h2>History</h2></div>
            <p className="muted small">Every past visit, including cancelled, missed (no-show) and expired unpaid bookings.</p>
            {past.length === 0 && <p className="muted">No past appointments.</p>}
            {past.map((a) => <HistoryRow key={a.id} a={a} />)}
          </section>
        </>
      )}

      {tab === 'guardians' && (
        <>
          {!data.isMinor && <DependentAdultCard record={record} onChanged={load} notify={notify} />}
          <GuardiansCard patientId={record.id} guardians={data.guardians} isMinor={data.isMinor} onChanged={load} notify={notify} />
        </>
      )}
      <Toast toast={toast} />
    </main>
  );
}

// The record is permanent; the online account is only a way in. A patient who lost access to their
// account (forgotten password, deleted Gmail) makes a new one, and the front desk moves the record to
// it after checking an ID. The old account is switched off; the family it booked for moves over.
function OnlineAccountCard({ record, onChanged, notify }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const account = record.account;
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/patients/${record.id}/account`, { email });
      setOpen(false);
      setEmail('');
      notify(res.message);
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <div className="card-title">
        <h2>Online account</h2>
        <button type="button" className="btn secondary small" onClick={() => { setError(''); setOpen(true); }}>
          {account ? 'Replace account' : 'Link account'}
        </button>
      </div>
      <p style={{ margin: 0 }}>
        {account ? <>Signs in with <strong>{account.email}</strong>{account.isActive ? '' : ' (switched off)'}</> : 'No online account. The patient books by phone or walk-in, or a relative books for them.'}
      </p>
      <p className="muted small">The patient record stays the same whatever account is used. Lost access to the old account? Let the patient sign up again, then replace it here.</p>
      {open && (
        <ConfirmDialog title={account ? 'Replace the online account?' : 'Link an online account?'} confirmLabel={account ? 'Replace account' : 'Link account'}
          busy={busy} disabled={!email.trim()} onCancel={() => setOpen(false)} onConfirm={save}
          message={`Check ${record.fullName}'s valid ID first (name and birth date). Then enter the email of the account they use now.`}>
          <Field id="ra-email" label="Email of their new account">
            <input id="ra-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <ul className="small">
            {account && <li>The old account ({account.email}) is switched off and can no longer sign in.</li>}
            {account && <li>The children and relatives it booked for move to the new account.</li>}
            <li>If the new account already made its own patient record, the two records are merged into this one.</li>
          </ul>
          <Alert>{error}</Alert>
        </ConfirmDialog>
      )}
    </section>
  );
}

// An adult who cannot book for themselves (elderly, a disability, other): their linked relatives may
// book for them. Set by the front desk, or when a relative adds them online.
function DependentAdultCard({ record, onChanged, notify }) {
  const [form, setForm] = useState({ dependentAdult: record.dependentAdult, careNeed: record.careNeed || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = form.dependentAdult !== record.dependentAdult || (form.careNeed || null) !== (record.careNeed || null);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await api.put(`/patients/${record.id}`, { dependentAdult: form.dependentAdult, careNeed: form.dependentAdult ? form.careNeed || null : null });
      notify('Saved');
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <div className="card-title"><h2>Needs help booking</h2></div>
      <label className="check">
        <input type="checkbox" checked={form.dependentAdult} onChange={(e) => setForm({ ...form, dependentAdult: e.target.checked })} />
        This adult needs a relative to book for them (their linked relatives below may book their visits)
      </label>
      {form.dependentAdult && (
        <div className="field" style={{ maxWidth: 360 }}>
          <label htmlFor="da-care">Reason</label>
          <select id="da-care" value={form.careNeed} onChange={(e) => setForm({ ...form, careNeed: e.target.value })}>
            <option value="">Not stated</option>
            {CARE_NEEDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      )}
      <p className="muted small">An adult who can book for themselves does not need this: they can let a relative book for them from their own account (My family › Who can book for you).</p>
      <Alert>{error}</Alert>
      {changed && <button type="button" className="btn small" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
    </section>
  );
}

// Missed visits (strikes) and the doctor's switch to let this patient book online again.
function MissedVisits({ patientId, strikes, override, canDecide, onChanged, notify }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.patch(`/patients/${patientId}/online-booking`, { allowed: !override });
      notify(res.message);
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <div className="card-title"><h2>Missed visits</h2></div>
      <p>
        <strong>{strikes.strikes}</strong> unexcused no-show{strikes.strikes === 1 ? '' : 's'} in the last 12 months
        ({strikes.recent} in the last 6 months).
      </p>
      {strikes.paused && <Alert type="warn">Online booking is paused (3 or more missed visits). The patient can still book by phone.</Alert>}
      {!strikes.paused && strikes.warning && <Alert type="info">2 or more missed visits in 6 months. Please remind the patient of the late-arrival rules.</Alert>}
      {override && <Alert type="info">A doctor allowed this patient to keep booking online.</Alert>}
      {canDecide && (strikes.strikes >= 3 || override) && (
        <button type="button" className="btn secondary small" onClick={toggle} disabled={busy}>
          {override ? 'Remove the exception' : 'Allow online booking again'}
        </button>
      )}
      <Alert>{error}</Alert>
      <p className="muted small">A missed visit stops counting after 12 months, or when the appointment's doctor excuses it (Appointments → Excuse no-show).</p>
    </section>
  );
}
