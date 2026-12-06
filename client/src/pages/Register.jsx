import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { authConfigured } from '../lib/supabase.js';
import { Alert, Field, TextInput } from '../components/ui.jsx';
import { checkPatientForm, checkPassword } from '../lib/patientForm.js';

// Account + patient form in one step. The patient form is only filled in here (for yourself)
// or on "My family" (for your children); staff register walk-ins at the clinic.
export default function Register() {
  const { register, resendConfirmation } = useAuth();
  const [form, setForm] = useState({ name: '', birthDate: '', sex: '', email: '', phone: '', password: '', privacyConsent: false });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (field) => (v) => setForm({ ...form, [field]: v });

  const submit = async (e) => {
    e.preventDefault();
    setMessage('');
    const found = { ...checkPatientForm(form), ...checkPassword(form.password) };
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) found.email = 'Enter a valid email address';
    setErrors(found);
    if (Object.keys(found).length) { setMessage('Please correct the highlighted fields and try again.'); return; }
    setBusy(true);
    try {
      const res = await register({ ...form, email: form.email.trim(), name: form.name.trim(), phone: form.phone.trim() });
      if (res.needsConfirmation) setSentTo(form.email.trim());
    } catch (err) {
      setMessage(err.message);
      if (err.code === 'EMAIL_TAKEN') setErrors({ email: 'This email is already registered' });
      if (err.code === 'WEAK_PASSWORD') setErrors({ password: 'Choose a stronger password' });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setMessage('');
    try { await resendConfirmation(sentTo); setResent(true); } 
    catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  };

  if (sentTo) {
    return (
      <main className="auth-wrap">
        <div className="card auth-card stack" style={{ textAlign: 'center' }}>
          <div className="done-mark" aria-hidden="true">✉</div>
          <h1>Check your email</h1>
          <p className="muted">We sent a confirmation link to <strong>{sentTo}</strong>. Open it to activate your account (check Spam too). Then you can book your first visit.</p>
          <Alert>{message}</Alert>
          {resent && <Alert type="success">We sent the link again.</Alert>}
          <button type="button" className="btn secondary" onClick={resend} disabled={busy}>Send the link again</button>
          <p className="muted small"><Link to="/login">Back to sign in</Link></p>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-wrap">
      <div className="card auth-card wide">
        <h1>Create your account</h1>
        <p className="muted">Your account and your patient form in one step. Accounts are for adults (18+); parents add their children after signing up.</p>
        {!authConfigured && <Alert>Sign-up is not set up yet (missing Supabase settings). Please contact the clinic.</Alert>}
        <Alert>{message}</Alert>
        <form onSubmit={submit} noValidate>
          <h2 className="h-small">Patient form</h2>
          <TextInput id="name" label="Full name" autoComplete="name" value={form.name} error={errors.name} onChange={set('name')} required />
          <div className="form-grid">
            <TextInput id="birthDate" label="Birth date" type="date" value={form.birthDate} error={errors.birthDate} onChange={set('birthDate')} required />
            <Field id="sex" label="Sex (optional)" error={errors.sex}>
              <select id="sex" value={form.sex} onChange={(e) => set('sex')(e.target.value)}>
                <option value="">Prefer not to say</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <TextInput id="phone" label="Mobile number" type="tel" autoComplete="tel" value={form.phone} error={errors.phone} onChange={set('phone')} required />
          </div>
          <h2 className="h-small">Sign-in details</h2>
          <div className="form-grid">
            <TextInput id="email" label="Email" type="email" autoComplete="email" value={form.email} error={errors.email} onChange={set('email')} required />
            <TextInput id="password" label="Password" type="password" autoComplete="new-password" value={form.password} error={errors.password}
              hint="At least 8 characters with a letter and a number." onChange={set('password')} required />
          </div>
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={form.privacyConsent} onChange={(e) => set('privacyConsent')(e.target.checked)} aria-invalid={errors.privacyConsent ? 'true' : 'false'} />
              I agree that Save &amp; Smile Dental Centre may store my contact and health information to manage my appointments and care.
            </label>
            {errors.privacyConsent && <span className="error" role="alert">{errors.privacyConsent}</span>}
          </div>
          <button className="btn block large" type="submit" disabled={busy || !authConfigured}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="muted small" style={{ marginTop: 18, textAlign: 'center' }}>Already have an account? <Link to="/login">Sign in</Link></p>
      </div>
    </main>
  );
}
