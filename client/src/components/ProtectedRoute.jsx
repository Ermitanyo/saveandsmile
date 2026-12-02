import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { Spinner } from './ui.jsx';

export const homeFor = (user) => (user.role === 'patient' ? '/dashboard' : '/staff');

// Only lets the listed roles in. This is only for convenience: the API checks permissions again.
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}
