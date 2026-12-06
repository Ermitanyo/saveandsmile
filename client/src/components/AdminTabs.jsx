import { NavLink } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';

// The Administration pages share one heading and switch with these tabs.
export default function AdminTabs() {
  const { can } = useAuth();
  const tab = (to, label) => <NavLink to={to} className={({ isActive }) => `tab${isActive ? ' active' : ''}`}>{label}</NavLink>;
  return (
    <div className="admin-head">
      <p className="eyebrow">Administration</p>
      <nav className="tabs" aria-label="Administration sections">
        {can('services.manage') && tab('/admin/services', 'Services')}
        {can('clinic.settings') && tab('/admin/hours', 'Clinic settings')}
        {can('reports.view') && tab('/admin/payments', 'Payments')}
        {can('accounts.manage') && tab('/admin/accounts', 'Staff accounts')}
        {can('leave.approve') && tab('/admin/doctor-schedules', 'Doctor schedules')}
      </nav>
    </div>
  );
}
