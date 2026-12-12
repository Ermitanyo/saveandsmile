import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { Alert, Spinner, TextInput, MobileInput } from '../../components/ui.jsx';
import PatientInfoForm, { formToProfile, profileToForm } from '../../components/PatientInfoForm.jsx';

export default function Profile() {
  const { user, setSession } = useAuth();
  const location = useLocation();
  const [account, setAccount] = useState({ name: '', phone: '' });
  const [profile, setProfile] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/users/me').then((res) => {
      setAccount({ name: res.data.user.name, phone: res.data.user.phone || '' });
      setProfile(profileToForm(res.data.ownRecord));
    }).catch((e) => setMessage(e.message));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    setSaved(false);
    try {
      const res = await api.put('/users/me', { name: account.name, phone: account.phone, profile: formToProfile(profile) });
      setSession(res.data);
      setProfile(profileToForm(res.data.ownRecord));
      setSaved(true);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!profile) return <main className="container page">{message ? <Alert>{message}</Alert> : <Spinner />}</main>;

  return (
    <main className="container page">
      <div className="page-header"><div><h1>My profile</h1><p>Your information helps the clinic prepare for your visit. Fields marked <span className="req-mark">*</span> are required before you can book an appointment.</p></div></div>
      {location.state && location.state.welcome && <Alert type="success">Welcome! Your account is ready. Please fill in the patient information form below; it is needed before you <Link to="/book">book an appointment</Link>.</Alert>}
      <form onSubmit={submit} noValidate>
        <fieldset>
          <legend>Account</legend>
          <div className="form-grid">
            <TextInput id="acc-name" label="Full name" value={account.name} onChange={(v) => setAccount({ ...account, name: v })} error={errors.name} required />
            <MobileInput id="acc-phone" label="Mobile number" value={account.phone} onChange={(v) => setAccount({ ...account, phone: v })} error={errors.phone} required />
            <TextInput id="acc-email" label="Email" value={user.email} onChange={() => {}} disabled hint="Your sign-in email cannot be changed here." />
          </div>
        </fieldset>
        <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="me" required />
        <Alert>{message}</Alert>
        {saved && <Alert type="success">Profile saved.</Alert>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
      </form>
    </main>
  );
}
