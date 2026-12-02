import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { api } from '../services/api.js';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);

  // Refresh the unread-notification badge whenever a patient moves to another page.
  useEffect(() => {
    if (user && user.role === 'patient') {
      api.get('/notifications').then((res) => setUnread(res.data.unread)).catch(() => {});
    } else {
      setUnread(0);
    }
  }, [user, location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const link = (to, label, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'active' : undefined)}>{label}</NavLink>
  );

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand" aria-label="Save and Smile Dental Centre home">
          <img src="/logo.png" alt="Save & Smile Dental Centre" />
        </Link>
        <nav className="nav-links" aria-label="Main navigation">
          {!user && (
            <>
              {link('/', 'Home', true)}
              {link('/login', 'Log in')}
              {link('/register', 'Register')}
            </>
          )}
          {user && user.role === 'patient' && (
            <>
              {link('/', 'Home', true)}
              {link('/book', 'Book')}
              {link('/dashboard', 'My Appointments')}
              <NavLink to="/notifications" className={({ isActive }) => (isActive ? 'active' : undefined)}>
                Notifications{unread > 0 && <span className="badge-dot" aria-label={`${unread} unread`}>{unread}</span>}
              </NavLink>
              {link('/profile', 'My Profile')}
            </>
          )}
          {user && (user.role === 'staff' || user.role === 'admin') && (
            <>
              {link('/staff', 'Dashboard', true)}
              {link('/staff/appointments', 'Appointments')}
              {link('/staff/patients', 'Patients')}
            </>
          )}
          {user && user.role === 'admin' && (
            <>
              {link('/admin/services', 'Services')}
              {link('/admin/hours', 'Clinic Hours')}
              {link('/admin/accounts', 'Staff')}
            </>
          )}
          {user && <button type="button" className="linklike" onClick={handleLogout}>Log out ({user.name.split(' ')[0]})</button>}
        </nav>
      </div>
    </header>
  );
}
