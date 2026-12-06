import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Alert, Spinner } from '../components/ui.jsx';
import { homeFor } from '../components/ProtectedRoute.jsx';

// The "confirm your email" link lands here. Supabase reads the link, signs the person in, and
// our AuthContext loads their account; then we send them to their home page.
export default function AuthCallback() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [timedOut, setTimedOut] = useState(false);
  const linkError = new URLSearchParams(window.location.hash.slice(1)).get('error_description')
    || new URLSearchParams(window.location.search).get('error_description');

  useEffect(() => { if (user) navigate(homeFor(user), { replace: true, state: { welcome: true } }); }, [user, navigate]);
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 10000);
    return () => clearTimeout(t);
  }, []);

  return (
    <main className="auth-wrap">
      <div className="card auth-card stack" style={{ textAlign: 'center' }}>
        {linkError || timedOut ? (
          <>
            <h1>We could not confirm this link</h1>
            <Alert>{linkError ? 'This link is invalid or has expired.' : 'This is taking longer than expected.'} Try signing in; if your email is not confirmed yet, you can ask for a new link there.</Alert>
            <Link className="btn" to="/login">Go to sign in</Link>
          </>
        ) : (
          <>
            <h1>Email confirmed</h1>
            <Spinner label="Signing you in…" />
          </>
        )}
      </div>
    </main>
  );
}
