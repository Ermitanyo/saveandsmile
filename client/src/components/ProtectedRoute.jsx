import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Spinner } from './ui.jsx';

export const homeFor = (user) => (user.role === 'patient' ? '/dashboard' : '/staff');

// Only lets the listed roles (or holders of one permission) in. This is only for convenience:
// the API checks permissions again on every request.
export default function ProtectedRoute({ roles, perm, children }) {
  const { user, ownRecord, loading, can } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // A patient must have their patient form on file before using the rest of the app.
  if (user.role === 'patient' && !ownRecord && location.pathname !== '/complete-profile') {
    return <Navigate to="/complete-profile" replace />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  if (perm && !can(perm)) return <Navigate to={homeFor(user)} replace />;
  return children;
}
