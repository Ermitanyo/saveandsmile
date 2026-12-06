import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';

const AuthContext = createContext(null);

// The server sends { user, permissions, ownRecord } after login and on /auth/me.
// `can('services.manage')` only decides what to SHOW; the API checks every permission again.
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get('/auth/me')
      .then((res) => { if (!cancelled) setSession(res.data); })
      .catch(() => { if (!cancelled) setSession(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    setSession(res.data);
    return res.data.user;
  }, []);

  const register = useCallback(async (form) => {
    const res = await api.post('/auth/register', form);
    setSession(res.data);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } finally { setSession(null); }
  }, []);

  const value = useMemo(() => {
    const permissions = session ? session.permissions : [];
    return {
      user: session ? session.user : null,
      ownRecord: session ? session.ownRecord : null,
      permissions,
      can: (p) => permissions.includes(p),
      setSession,
      loading, login, register, logout,
    };
  }, [session, loading, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
