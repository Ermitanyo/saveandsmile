import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Alert, TextInput } from '../components/ui.jsx';
import { homeFor } from '../components/ProtectedRoute.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const user = await login(form.email, form.password);
      const from = location.state && location.state.from;
      navigate(from && user.role === 'patient' ? from : homeFor(user), { replace: true });
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container page" style={{ maxWidth: 460 }}>
      <div className="card">
        <h1>Log in</h1>
        <Alert>{message}</Alert>
        <form onSubmit={submit} noValidate>
          <TextInput id="email" label="Email" type="email" autoComplete="email" value={form.email} error={errors.email}
            onChange={(v) => setForm({ ...form, email: v })} required />
          <TextInput id="password" label="Password" type="password" autoComplete="current-password" value={form.password} error={errors.password}
            onChange={(v) => setForm({ ...form, password: v })} required />
          <button className="btn block" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="muted" style={{ marginTop: 14 }}>New patient? <Link to="/register">Create an account</Link></p>
      </div>
    </main>
  );
}
