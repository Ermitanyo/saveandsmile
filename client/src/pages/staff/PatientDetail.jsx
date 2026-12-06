import { useEffect, useState } from 'react';
import { DateTile } from '../../components/AppointmentRow.jsx';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api.js';
import { fmtDate, fmtTime } from '../../lib/format.js';
import { Alert, Spinner, StatusBadge } from '../../components/ui.jsx';
import PatientInfoForm, { formToProfile, profileToForm } from '../../components/PatientInfoForm.jsx';
import PatientIdentityFields, { formToIdentity, identityToForm } from '../../components/PatientIdentityFields.jsx';
import GuardiansCard from '../../components/GuardiansCard.jsx';
import { useToast } from '../../hooks/useToast.js';
import { Toast } from '../../components/ui.jsx';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { SOURCE_LABELS } from '../../lib/policy.js';

export default function PatientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [profile, setProfile] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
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
    setSaved(false);
    try {
      const res = await api.put(`/patients/${id}`, { ...formToIdentity(identity), profile: formToProfile(profile) });
      setData({ ...data, record: res.data });
      setIdentity(identityToForm(res.data));
      setProfile(profileToForm(res.data));
      setSaved(true);
      setEditing(false);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data || !identity) return <main className="container page">{message ? <Alert>{message}</Alert> : <Spinner />}</main>;
  const { record } = data;
  const startEdit = () => { setSaved(false); setMessage(''); setEditing(true); };
  const cancelEdit = () => {
    setIdentity(identityToForm(record)); setProfile(profileToForm(record)); setErrors({}); setMessage(''); setEditing(false);
  };

  return (
    <main className="container page">
      <div className="page-header">
        <div>
          <h1>{record.fullName} {data.isMinor && <span className="chip minor">MINOR</span>}</h1>
          <p><Link to="/staff/patients">← All patients</Link> · {data.age !== null ? `${data.age} years old · ` : ''}{data.hasAccount ? 'Has an online account' : 'No online account'}</p>
        </div>
        <button type="button" className="btn" onClick={() => navigate('/staff/appointments', { state: { bookFor: record } })}>Book appointment</button>
      </div>

      <form onSubmit={submit} noValidate>
        <div className="row between record-toolbar">
          <p className="muted small">{editing ? 'Editing: change what you need, then press Save.' : 'Patient record (read only). Press Edit to change it.'}</p>
          {!editing ? (
            <button type="button" className="btn secondary" onClick={startEdit}>Edit</button>
          ) : (
            <div className="row">
              <button type="button" className="btn secondary" onClick={cancelEdit} disabled={busy}>Cancel</button>
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          )}
        </div>
        {saved && <Alert type="success">Patient saved.</Alert>}
        <fieldset className="readonly-form" disabled={!editing}>
          <PatientIdentityFields value={identity} onChange={setIdentity} errors={errors} idPrefix="pd" />
          <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="pd" />
        </fieldset>
        <Alert>{message}</Alert>
        {editing && (
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn secondary" onClick={cancelEdit} disabled={busy}>Cancel</button>
            <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        )}
      </form>

      {data.strikes && (data.strikes.strikes > 0 || data.record.onlineBookingOverride) && (
        <MissedVisits patientId={record.id} strikes={data.strikes} override={record.onlineBookingOverride}
          canDecide={can('payments.waive')} onChanged={load} notify={notify} />
      )}

      <GuardiansCard patientId={record.id} guardians={data.guardians} isMinor={data.isMinor} onChanged={load} notify={notify} />

      <section className="card" style={{ marginTop: 24 }}>
        <div className="card-title"><h2>Appointment history</h2></div>
        {data.appointments.length === 0 && <p className="muted">No appointments yet.</p>}
        {data.appointments.map((a) => (
          <div key={a.id} className="appt">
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
        ))}
      </section>
      <Toast toast={toast} />
    </main>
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
    <section className="card" style={{ marginTop: 24 }}>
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
