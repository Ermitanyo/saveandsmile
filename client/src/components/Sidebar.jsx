import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { api } from '../services/api.js';

// Small line icons (24x24, drawn with the current text colour).
const PATHS = {
  dashboard: 'M4 13h6V4H4v9zm0 7h6v-5H4v5zm10 0h6v-9h-6v9zm0-16v5h6V4h-6z',
  calendar: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z',
  users: 'M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 19v-1a4 4 0 00-3-3.87M16 3.13a3.5 3.5 0 010 6.74',
  clock: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
  admin: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  qr: 'M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 0h2v2h-2v-2zm4 0h2v2h-2v-2zm-4 4h2v2h-2v-2zm4 0h2v2h-2v-2z',
  plus: 'M12 5v14M5 12h14',
  heart: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z',
  bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  user: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
};
export const Icon = ({ name }) => (
  <svg className="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// The first Administration page this user may open.
export const adminHome = (can) => (can('services.manage') ? '/admin/services'
  : can('clinic.settings') ? '/admin/hours'
    : can('accounts.manage') ? '/admin/accounts'
      : '/admin/doctor-schedules');

export default function Sidebar() {
  const { user, logout, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [pendingLeave, setPendingLeave] = useState(0); // lead doctor: leave requests to approve
  const [open, setOpen] = useState(false); // drawer on phones

  // Close the drawer after navigating; refresh the patient's unread-updates badge.
  useEffect(() => {
    setOpen(false);
    if (user.role === 'patient') api.get('/notifications').then((res) => setUnread(res.data.unread)).catch(() => {});
    if (can('leave.approve')) api.get('/leave?status=pending').then((res) => setPendingLeave(res.data.length)).catch(() => {});
  }, [user, location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const item = (to, icon, label, { end = false, badge = 0, activeFor } = {}) => (
    <NavLink to={to} end={end}
      className={({ isActive }) => `side-link${isActive || (activeFor && location.pathname.startsWith(activeFor)) ? ' active' : ''}`}>
      <Icon name={icon} /><span>{label}</span>
      {badge > 0 && <span className="badge-dot" aria-label={`${badge} new`}>{badge}</span>}
    </NavLink>
  );

  const clinic = user.role !== 'patient';
  const showAdmin = can('services.manage') || can('clinic.settings') || can('accounts.manage') || can('reports.view') || can('leave.approve');
  const roleLabel = user.isLeadDoctor ? 'Lead doctor' : { patient: 'Patient', staff: 'Front desk', doctor: 'Doctor' }[user.role];

  return (
    <>
      {/* Phone top bar */}
      <header className="mobile-bar">
        <Link to={clinic ? '/staff' : '/dashboard'} className="brand"><img src="/logo-wide.png" alt="Save & Smile Dental Centre" /></Link>
        <button type="button" className="nav-toggle" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(true)}>
          <span className="sr-only">Open menu</span>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </header>
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside id="sidebar" className={`sidebar${open ? ' open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-head">
          <Link to={clinic ? '/staff' : '/dashboard'} className="brand"><img src="/logo-wide.png" alt="Save & Smile Dental Centre" /></Link>
          <button type="button" className="sidebar-close" onClick={() => setOpen(false)}>
            <span className="sr-only">Close menu</span>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </div>

        <nav className="side-nav">
          {!clinic && (
            <>
              <Link to="/book" className="btn block side-cta"><Icon name="plus" />Book an appointment</Link>
              <p className="side-section">My care</p>
              {item('/dashboard', 'calendar', 'My appointments')}
              {item('/family', 'heart', 'My family')}
              {item('/notifications', 'bell', 'Updates', { badge: unread })}
              {item('/profile', 'user', 'My profile')}
            </>
          )}
          {clinic && (
            <>
              <p className="side-section">Clinic</p>
              {item('/staff', 'dashboard', 'Dashboard', { end: true })}
              {item('/staff/appointments', 'calendar', 'Appointments')}
              {item('/staff/patients', 'users', 'Patients')}
              {can('appointments.manage') && item('/staff/check-in', 'qr', 'Scan check-in')}
              {can('schedule.own') && item('/doctor/schedule', 'clock', 'My schedule')}
            </>
          )}
          {showAdmin && (
            <div className="side-divider">
              {/* The badge counts leave requests waiting for the lead doctor (Administration → Doctor schedules). */}
              {item(adminHome(can), 'admin', 'Administration', { activeFor: '/admin', badge: pendingLeave })}
            </div>
          )}
        </nav>

        <div className="side-user">
          <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
          <div className="side-user-text">
            <strong>{user.displayName || user.name}</strong>
            <span>{roleLabel}</span>
          </div>
          <button type="button" className="icon-btn" onClick={handleLogout} title="Sign out">
            <Icon name="logout" /><span className="sr-only">Sign out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
