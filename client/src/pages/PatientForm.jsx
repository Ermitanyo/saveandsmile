import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { CLINIC } from '../lib/clinic.js';
import { Alert } from '../components/ui.jsx';
import PatientIdentityFields, { emptyIdentity, formToIdentity } from '../components/PatientIdentityFields.jsx';
import PatientInfoForm, { emptyProfile, formToProfile } from '../components/PatientInfoForm.jsx';

// Public patient sign-up form, opened by scanning the clinic's QR code (like a Google Form).
// It creates a patient record for the clinic; it does not create a login account.
export default function PatientForm() {
  const [identity, setIdentity] = useState({ ...emptyIdentity });
  const [profile, setProfile] = useState({ ...emptyProfile });
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(''); // hidden spam trap: real people leave it empty
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const res = await api.post('/patients/self-register', {
        ...formToIdentity(identity), profile: formToProfile(profile), privacyConsent: consent, website,
      });
      setDone({ name: identity.fullName, message: res.message });
      window.scrollTo(0, 0);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <main className="container page form-page">
        <div className="card stack" style={{ textAlign: 'center' }}>
          <div className="done-mark" aria-hidden="true">✓</div>
          <h1>Thank you, {done.name.split(' ')[0]}!</h1>
          <p className="muted">{done.message}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link className="btn" to="/register">Create an account to book online</Link>
            <button type="button" className="btn secondary" onClick={() => { setDone(null); setIdentity({ ...emptyIdentity }); setProfile({ ...emptyProfile }); setConsent(false); }}>
              Fill in another form
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="container page form-page">
      <div className="page-header banner">
        <div>
          <p className="eyebrow">{CLINIC.name}</p>
          <h1>Patient information form</h1>
          <p>Fill this in before your visit so we can get you ready faster. Filling in for a child? Enter the child's details; we will ask for yours too.</p>
        </div>
      </div>

      <form className="card" onSubmit={submit} noValidate>
        <PatientIdentityFields value={identity} onChange={setIdentity} errors={errors} idPrefix="pf" />
        <PatientInfoForm value={profile} onChange={setProfile} errors={errors} idPrefix="pf" />

        {/* Spam trap, hidden from people and screen readers */}
        <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
          <label htmlFor="pf-website">Website</label>
          <input id="pf-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        <div className="field">
          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={errors.privacyConsent ? 'true' : 'false'} />
            I agree that {CLINIC.name} may keep this contact and health information to manage appointments and care.
          </label>
          {errors.privacyConsent && <span className="error" role="alert">{errors.privacyConsent}</span>}
        </div>
        <Alert>{message}</Alert>
        <button className="btn block large" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send my form'}</button>
        <p className="muted small" style={{ marginTop: 12, textAlign: 'center' }}>Already have an account? <Link to="/login">Sign in</Link> to book online.</p>
      </form>
    </main>
  );
}
