import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { authConfigured } from '../lib/supabase.js';
import { Alert, TextInput } from '../components/ui.jsx';
import { homeFor } from '../components/ProtectedRoute.jsx';

export default function Login() {
  const { user, login, resendConfirmation } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState(location.state && location.state.notice ? location.state.notice : '');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  // Already signed in (for example, right after an email link): go to the right home page.
  useEffect(() => { if (user) navigate(homeFor(user), { replace: true }); }, [user, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    setNotice('');
    setUnconfirmed(false);
    try {
      const u = await login(form.email.trim(), form.password);
      const from = location.state && location.state.from;
      navigate(from && u.role === 'patient' ? from : homeFor(u), { replace: true });
    } catch (err) {
      setMessage(err.message);
      setUnconfirmed(err.code === 'EMAIL_NOT_CONFIRMED');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    try {
      await resendConfirmation(form.email.trim());
      setMessage('');
      setUnconfirmed(false);
      setNotice('We sent a new confirmation link. Open it on any device, then sign in.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-wrap">
      <div className="card auth-card">
        <h1>Welcome back</h1>
        <p className="muted">Sign in to book and manage your appointments.</p>
        {!authConfigured && <Alert>Sign-in is not set up yet (missing Supabase settings). Please contact the clinic.</Alert>}
        <Alert type="success">{notice}</Alert>
        <Alert>{message}</Alert>
        {unconfirmed && (
          <p><button type="button" className="text-btn" onClick={resend} disabled={busy || !form.email}>Send the confirmation link again</button></p>
        )}
        <form onSubmit={submit} noValidate>
          <TextInput id="email" label="Email" type="email" autoComplete="email" value={form.email}
            onChange={(v) => setForm({ ...form, email: v })} required />
          <TextInput id="password" label="Password" type="password" autoComplete="current-password" value={form.password}
            onChange={(v) => setForm({ ...form, password: v })} required />
          <p className="small" style={{ marginTop: -6, textAlign: 'right' }}><Link to="/forgot-password">Forgot your password?</Link></p>
          <button className="btn block large" type="submit" disabled={busy || !authConfigured}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="muted small" style={{ marginTop: 18, textAlign: 'center' }}>New patient? <Link to="/register">Create an account</Link></p>
      </div>
    </main>
  );
}
