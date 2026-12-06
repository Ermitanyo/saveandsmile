import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';

// Top bar for visitors who are not signed in. Signed-in users get the sidebar (Sidebar.jsx).
export default function Navbar() {
  const location = useLocation();
  const [open, setOpen] = useState(false); // phone menu

  useEffect(() => { setOpen(false); }, [location.pathname]);

  const link = (to, label, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'active' : undefined)}>{label}</NavLink>
  );

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand" aria-label="Save and Smile Dental Centre home">
          <img src="/logo-wide.png" alt="Save & Smile Dental Centre" />
        </Link>
        <button type="button" className="nav-toggle" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen((o) => !o)}>
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            {open
              ? <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              : <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
          </svg>
        </button>
        <nav id="main-nav" className={`nav-links${open ? ' open' : ''}`} aria-label="Main navigation">
          {link('/', 'Home', true)}
          {link('/patient-form', 'Patient form')}
          {link('/login', 'Sign in')}
          <Link className="nav-cta" to="/register">Book a visit</Link>
        </nav>
      </div>
    </header>
  );
}
