import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { api } from '../services/api.js';

// The Administration pages share one heading and switch with these tabs.
export default function AdminTabs() {
  const { can } = useAuth();
  const location = useLocation();
  // Same red count as on "Administration" in the sidebar, so it is clear where it comes from:
  // leave requests waiting for the lead doctor.
  const [pendingLeave, setPendingLeave] = useState(0);
  const canApprove = can('leave.approve');
  useEffect(() => {
    if (canApprove) api.get('/leave?status=pending').then((res) => setPendingLeave(res.data.length)).catch(() => {});
  }, [canApprove, location.pathname]);
  const tab = (to, label, badge = 0) => (
    <NavLink to={to} className={({ isActive }) => `tab${isActive ? ' active' : ''}`}>
      {label}
      {badge > 0 && <span className="badge-dot" aria-label={`${badge} waiting for approval`}>{badge}</span>}
    </NavLink>
  );
  return (
    <div className="admin-head">
      <p className="eyebrow">Administration</p>
      <nav className="tabs" aria-label="Administration sections">
        {can('services.manage') && tab('/admin/services', 'Services')}
        {can('clinic.settings') && tab('/admin/hours', 'Clinic settings')}
        {can('reports.view') && tab('/admin/payments', 'Payments')}
        {can('accounts.manage') && tab('/admin/accounts', 'Staff accounts')}
        {can('leave.approve') && tab('/admin/doctor-schedules', 'Doctor schedules', pendingLeave)}
      </nav>
    </div>
  );
}
