import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Alert, TextInput } from '../components/ui.jsx';

export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setMessage('Enter a valid email address.'); return; }
    setBusy(true);
    setMessage('');
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-wrap">
      <div className="card auth-card">
        <h1>Reset your password</h1>
        {sent ? (
          // Same answer whether or not the email has an account, so nobody can test which emails are registered.
          <Alert type="success">If an account exists for {email.trim()}, we sent a link to set a new password. Check your inbox (and Spam).</Alert>
        ) : (
          <>
            <p className="muted">Enter your account email and we will send you a link to choose a new password.</p>
            <Alert>{message}</Alert>
            <form onSubmit={submit} noValidate>
              <TextInput id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} required />
              <button className="btn block large" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
            </form>
          </>
        )}
        <p className="muted small" style={{ marginTop: 18, textAlign: 'center' }}><Link to="/login">Back to sign in</Link></p>
      </div>
    </main>
  );
}
