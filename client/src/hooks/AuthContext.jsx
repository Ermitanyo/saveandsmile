import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';
import { supabase, friendlyAuthError } from '../lib/supabase.js';

const AuthContext = createContext(null);

// Where Supabase's email links send people back to.
const callbackUrl = () => `${window.location.origin}/auth/callback`;
const resetUrl = () => `${window.location.origin}/reset-password`;

// Two layers:
//  - Supabase Auth knows WHO is signed in (email + password, confirmed email).
//  - Our API (/auth/me) knows WHAT they may do: { user, permissions, ownRecord }.
// `can('services.manage')` only decides what to SHOW; the API checks every permission again.
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const res = await api.get('/auth/me');
    setSession(res.data);
    return res.data;
  }, []);

  useEffect(() => {
    if (!supabase) { setLoading(false); return undefined; }
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) await loadMe().catch(() => setSession(null));
      if (active) setLoading(false);
    });
    // Fires after signing in, after an email link signs the person in, and on sign-out.
    // (Supabase advises not to await other calls inside this callback, hence setTimeout.)
    const { data: listener } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') setSession(null);
      if ((event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && s) {
        setTimeout(() => {
          loadMe().catch(() => setSession(null)).finally(() => { if (active) setLoading(false); });
        }, 0);
      }
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [loadMe]);

  const login = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw friendlyAuthError(error);
    try {
      return (await loadMe()).user;
    } catch (e) {
      await supabase.auth.signOut(); // e.g. a deactivated clinic account
      throw e;
    }
  }, [loadMe]);

  // Creates the Supabase login. The patient form travels with it (user_metadata) and becomes the
  // patient's record on their first sign-in, after they confirm their email.
  // Returns { needsConfirmation: true } when Supabase is waiting for the email link.
  const register = useCallback(async ({ email, password, name, phone, birthDate, sex, privacyConsent }) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: callbackUrl(), data: { name, phone, birthDate, sex: sex || null, privacyConsent } },
    });
    if (error) throw friendlyAuthError(error);
    // With email confirmation on, Supabase does not say "already registered" (privacy); it returns
    // a user with no identities instead.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw friendlyAuthError({ code: 'user_already_exists' });
    }
    if (data.session) { await loadMe(); return { needsConfirmation: false }; }
    return { needsConfirmation: true };
  }, [loadMe]);

  const resendConfirmation = useCallback(async (email) => {
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callbackUrl() } });
    if (error) throw friendlyAuthError(error);
  }, []);

  const requestPasswordReset = useCallback(async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetUrl() });
    if (error) throw friendlyAuthError(error);
  }, []);

  const updatePassword = useCallback(async (password) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw friendlyAuthError(error);
  }, []);

  const logout = useCallback(async () => {
    try { await supabase.auth.signOut(); } finally { setSession(null); }
  }, []);

  const value = useMemo(() => {
    const permissions = session ? session.permissions : [];
    return {
      user: session ? session.user : null,
      ownRecord: session ? session.ownRecord : null,
      permissions,
      can: (p) => permissions.includes(p),
      setSession, reload: loadMe,
      loading, login, register, logout, resendConfirmation, requestPasswordReset, updatePassword,
    };
  }, [session, loading, loadMe, login, register, logout, resendConfirmation, requestPasswordReset, updatePassword]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
