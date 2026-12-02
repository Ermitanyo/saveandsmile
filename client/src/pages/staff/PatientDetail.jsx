import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api.js';
import { fmtDate, fmtTime } from '../../lib/format.js';
import { Alert, Spinner, StatusBadge, TextInput } from '../../components/ui.jsx';
import PatientInfoForm, { formToProfile, profileToForm } from '../../components/PatientInfoForm.jsx';

export default function PatientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [patient, setPatient] = useState(null);
  const [account, setAccount] = useState({ name: '', phone: '', email: '' });
  const [profile, setProfile] = useState(null);
  const [history, setHistory] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/users/patients/${id}`).then((res) => {
      const { user, profile: p, appointments } = res.data;
      setPatient(user);
      setAccount({ name: user.name, phone: user.phone || '', email: user.email || '' });
      setProfile(profileToForm(p));
      setHistory(appointments);
    }).catch((e) => setMessage(e.message));
  }, [id]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    setSaved(false);
    try {
      const body = { name: account.name, phone: account.phone, profile: formToProfile(profile) };
      if (!patient.email && account.email) body.email = account.email;
      const res = await api.put(`/users/patients/${id}`, body);
      setPatient({ ...patient, ...res.data.user });
      setProfile(profileToForm(res.data.profile));
      setSaved(true);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!patient || !profile) return <main className="container page">{message ? <Alert>{message}</Alert> : <Spinner />}</main>;

  return (
    <main className="container page">
      <div className="page-header">
        <div><h1>{patient.name}</h1><p><Link to="/staff/patients">← All patients</Link> · {patient.hasAccount ? 'Has an online account' : 'Walk-in patient (no online account)'}</p></div>
        <button type="button" className="btn" onClick={() => navigate('/staff/appointments', { state: { bookFor: { id: patient.id, name: patient.name, phone: patient.phone } } })}>Book appointment</button>
      </div>

      <form onSubmit={submit} noValidate>
        <fieldset>
          <legend>Contact</legend>
          <div className="form-grid">
            <TextInput id="pd-name" label="Full name" value={account.name} onChange={(v) => setAccount({ ...account, name: v })} error={errors.name} required />
            <TextInput id="pd-phone" label="Mobile number" type="tel" value={account.phone} onChange={(v) => setAccount({ ...account, phone: v })} error={errors.phone} required />
            <TextInput id="pd-email" label="Email" type="email" value={account.email} onChange={(v) => setAccount({ ...account, email: v })}
              error={errors.email} readOnly={Boolean(patient.email)} hint={patient.email ? 'Email cannot be changed once set.' : 'Optional'} />
          </div>
        </fieldset>
        <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="pd" />
        <Alert>{message}</Alert>
        {saved && <Alert type="success">Patient saved.</Alert>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save patient'}</button>
      </form>

      <section className="card" style={{ marginTop: 24 }}>
        <div className="card-title"><h2>Appointment history</h2></div>
        {history.length === 0 && <p className="muted">No appointments yet.</p>}
        {history.map((a) => (
          <div key={a.id} className="appt">
            <div className="appt-date"><div className="d">{fmtDate(a.date, { month: 'short', day: 'numeric', year: 'numeric' })}</div><div>{fmtTime(a.startTime)}</div></div>
            <div className="appt-main">{a.service}</div>
            <StatusBadge status={a.status} />
          </div>
        ))}
      </section>
    </main>
  );
}
