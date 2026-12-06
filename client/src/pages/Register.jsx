import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Alert, Field, TextInput } from '../components/ui.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', birthDate: '', sex: '', email: '', phone: '', password: '', privacyConsent: false });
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
      await register({ ...form, sex: form.sex || undefined });
      navigate('/profile', { replace: true, state: { welcome: true } });
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-wrap">
      <div className="card auth-card wide">
        <h1>Create your account</h1>
        <p className="muted">Book and track your visits online. Accounts are for adults (18+). Parents can add their children after signing up.</p>
        <Alert>{message}</Alert>
        <form onSubmit={submit} noValidate>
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
          <TextInput id="email" label="Email" type="email" autoComplete="email" value={form.email} error={errors.email} onChange={set('email')} required />
          <TextInput id="phone" label="Mobile number" type="tel" autoComplete="tel" value={form.phone} error={errors.phone} onChange={set('phone')} required />
          </div>
          <TextInput id="password" label="Password" type="password" autoComplete="new-password" value={form.password} error={errors.password}
            hint="At least 8 characters with a letter and a number." onChange={set('password')} required />
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={form.privacyConsent} onChange={(e) => set('privacyConsent')(e.target.checked)} aria-invalid={errors.privacyConsent ? 'true' : 'false'} />
              I agree that Save &amp; Smile Dental Centre may store my contact and health information to manage my appointments and care.
            </label>
            {errors.privacyConsent && <span className="error" role="alert">{errors.privacyConsent}</span>}
          </div>
          <button className="btn block large" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="muted small" style={{ marginTop: 18, textAlign: 'center' }}>Already have an account? <Link to="/login">Sign in</Link></p>
      </div>
    </main>
  );
}
