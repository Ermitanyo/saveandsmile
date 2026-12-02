import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Alert, TextInput } from '../components/ui.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', privacyConsent: false });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field) => (v) => setForm({ ...form, [field]: v });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      await register(form);
      navigate('/profile', { replace: true, state: { welcome: true } });
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container page" style={{ maxWidth: 520 }}>
      <div className="card">
        <h1>Create your account</h1>
        <p className="muted">Register once, then book and track your appointments online.</p>
        <Alert>{message}</Alert>
        <form onSubmit={submit} noValidate>
          <TextInput id="name" label="Full name" autoComplete="name" value={form.name} error={errors.name} onChange={set('name')} required />
          <TextInput id="email" label="Email" type="email" autoComplete="email" value={form.email} error={errors.email} onChange={set('email')} required />
          <TextInput id="phone" label="Mobile number" type="tel" autoComplete="tel" value={form.phone} error={errors.phone} onChange={set('phone')} required />
          <TextInput id="password" label="Password" type="password" autoComplete="new-password" value={form.password} error={errors.password}
            hint="At least 8 characters with a letter and a number." onChange={set('password')} required />
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={form.privacyConsent} onChange={(e) => set('privacyConsent')(e.target.checked)} aria-invalid={errors.privacyConsent ? 'true' : 'false'} />
              I agree that Save &amp; Smile Dental Centre may store my contact and health information to manage my appointments and care.
            </label>
            {errors.privacyConsent && <span className="error" role="alert">{errors.privacyConsent}</span>}
          </div>
          <button className="btn block" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="muted" style={{ marginTop: 14 }}>Already registered? <Link to="/login">Log in</Link></p>
      </div>
    </main>
  );
}
