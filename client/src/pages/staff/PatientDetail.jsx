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
  const [toast, notify] = useToast();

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
      setSaved(true);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data || !identity) return <main className="container page">{message ? <Alert>{message}</Alert> : <Spinner />}</main>;
  const { record } = data;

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
        <PatientIdentityFields value={identity} onChange={setIdentity} errors={errors} idPrefix="pd" />
        <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="pd" />
        <Alert>{message}</Alert>
        {saved && <Alert type="success">Patient saved.</Alert>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save patient'}</button>
      </form>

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
            </div>
            <div className="appt-side"><StatusBadge status={a.status} /></div>
          </div>
        ))}
      </section>
      <Toast toast={toast} />
    </main>
  );
}
