import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { fmtDate } from '../../lib/format.js';
import { Alert, Empty, Spinner, Toast } from '../../components/ui.jsx';
import AppointmentRow from '../../components/AppointmentRow.jsx';

const Stat = ({ num, label }) => (
  <div className="card stat"><div className="num">{num}</div><div className="label">{label}</div></div>
);

export default function StaffDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/dashboard/staff')).data, []);
  const [toast, notify] = useToast();

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Clinic dashboard</h1><p>{data ? fmtDate(data.today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : 'Today'}</p></div>
        <Link className="btn" to="/staff/appointments">Manage appointments</Link>
      </div>

      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>

      {data && (
        <>
          <div className="grid cols-4">
            <Stat num={data.pendingRequests.length} label="Pending requests" />
            <Stat num={data.todayAppointments.length} label="Appointments today" />
            <Stat num={data.stats.upcomingConfirmed} label="Upcoming confirmed" />
            <Stat num={data.stats.totalPatients} label="Registered patients" />
          </div>

          <section className="card">
            <div className="card-title"><h2>Pending requests</h2><span className="muted small">Confirm or decline</span></div>
            {data.pendingRequests.length === 0
              ? <Empty>No requests waiting. 🎉</Empty>
              : data.pendingRequests.map((a) => <AppointmentRow key={a.id} appointment={a} showPatient onChanged={reload} notify={notify} />)}
          </section>

          <section className="card">
            <div className="card-title"><h2>Today's appointments</h2></div>
            {data.todayAppointments.length === 0
              ? <Empty>Nothing scheduled for today.</Empty>
              : data.todayAppointments.map((a) => <AppointmentRow key={a.id} appointment={a} showPatient onChanged={reload} notify={notify} />)}
          </section>

          <section className="card">
            <div className="card-title"><h2>This month</h2></div>
            <div className="grid cols-4">
              <Stat num={data.stats.month.total} label="Total bookings" />
              <Stat num={data.stats.month.completed} label="Completed" />
              <Stat num={data.stats.month.cancelled} label="Cancelled" />
              <Stat num={data.stats.month.no_show} label="No-shows" />
            </div>
            {user.role === 'admin' && data.byService && (
              <div style={{ marginTop: 18 }}>
                <h3>Bookings by service (not counting cancelled)</h3>
                {data.byService.map((s) => {
                  const max = Math.max(1, ...data.byService.map((x) => x.count));
                  return (
                    <div key={s.serviceId} className="row" style={{ flexWrap: 'nowrap', margin: '6px 0' }}>
                      <div style={{ width: 200, flex: 'none' }}>{s.name}</div>
                      <div style={{ flex: 1, background: '#f0e8f3', borderRadius: 6, height: 14 }}>
                        <div style={{ width: `${(s.count / max) * 100}%`, background: 'var(--purple)', height: '100%', borderRadius: 6 }} />
                      </div>
                      <strong style={{ width: 28, textAlign: 'right' }}>{s.count}</strong>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
      <Toast toast={toast} />
    </main>
  );
}
