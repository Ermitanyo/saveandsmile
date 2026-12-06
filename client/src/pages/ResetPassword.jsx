import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { checkPassword } from '../lib/patientForm.js';
import { Alert, Spinner, TextInput } from '../components/ui.jsx';
import { homeFor } from '../components/ProtectedRoute.jsx';

// Opened from the "reset password" email. Supabase signs the person in from the link
// (a short-lived recovery session), then they choose a new password here.
export default function ResetPassword() {
  const { updatePassword, user } = useAuth();
  const navigate = useNavigate();
  const [ready, setReady] = useState(null); // null = checking, true = link ok, false = link invalid
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const linkError = new URLSearchParams(window.location.hash.slice(1)).get('error_description');

  useEffect(() => {
    if (!supabase || linkError) { setReady(false); return undefined; }
    // The session from the link can take a moment to appear.
    let tries = 0;
    const timer = setInterval(async () => {
      const { data } = await supabase.auth.getSession();
      tries += 1;
      if (data.session) { setReady(true); clearInterval(timer); } else if (tries > 10) { setReady(false); clearInterval(timer); }
    }, 300);
    return () => clearInterval(timer);
  }, [linkError]);

  const submit = async (e) => {
    e.preventDefault();
    const err = checkPassword(password).password || (password !== confirm ? 'The two passwords do not match' : '');
    if (err) { setMessage(err); return; }
    setBusy(true);
    setMessage('');
    try {
      await updatePassword(password);
      navigate(user ? homeFor(user) : '/login', { replace: true, state: { notice: 'Your password was changed.' } });
    } catch (e2) {
      setMessage(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-wrap">
      <div className="card auth-card">
        <h1>Choose a new password</h1>
        {ready === null && <Spinner label="Checking your link…" />}
        {ready === false && (
          <>
            <Alert>This reset link is invalid or has expired. Please ask for a new one.</Alert>
            <p className="small"><Link to="/forgot-password">Send a new reset link</Link></p>
          </>
        )}
        {ready && (
          <form onSubmit={submit} noValidate>
            <Alert>{message}</Alert>
            <TextInput id="password" label="New password" type="password" autoComplete="new-password" value={password}
              hint="At least 8 characters with a letter and a number." onChange={setPassword} required />
            <TextInput id="confirm" label="Type it again" type="password" autoComplete="new-password" value={confirm} onChange={setConfirm} required />
            <button className="btn block large" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
