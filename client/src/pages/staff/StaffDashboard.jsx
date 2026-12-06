import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { fmtDate, fmtTime } from '../../lib/format.js';
import { Alert, Empty, Spinner, StatusBadge } from '../../components/ui.jsx';

// The clinic dashboard is a read-only overview (numbers and lists).
// Confirming, cancelling and checking in happen on the Appointments page.

const Stat = ({ num, label, accent = false, to, state }) => {
  const body = <><div className="num">{num}</div><div className="label">{label}</div></>;
  const cls = `card stat${accent ? ' accent' : ''}${to ? ' stat-link' : ''}`;
  return to ? <Link className={cls} to={to} state={state}>{body}</Link> : <div className={cls}>{body}</div>;
};

// One read-only line: time, patient and service, doctor, status.
const MiniRow = ({ a, showDate = false }) => (
  <div className="mini-row">
    <div className="mini-time">
      {showDate && <span className="muted small">{fmtDate(a.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>}
      <strong>{fmtTime(a.startTime)}</strong>
    </div>
    <div className="mini-main">
      <div className="appt-title">{a.patientName}</div>
      <div className="appt-meta">{a.service?.name} · {a.doctorName}</div>
    </div>
    <StatusBadge status={a.status} />
  </div>
);

export default function StaffDashboard() {
  const { user } = useAuth();
  const { data, loading, error } = useAsync(async () => (await api.get('/dashboard/staff')).data, []);

  return (
    <main className="container page stack">
      <div className="page-header banner">
        <div>
          <p className="eyebrow">{data ? fmtDate(data.today, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Today'}</p>
          <h1>Good day, {user.displayName || user.name.split(' ')[0]}</h1>
          <p>Here is how the clinic is doing today and this month.</p>
        </div>
      </div>

      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>

      {data && (
        <>
          <div className="grid cols-4">
            <Stat num={data.pendingRequests.length} label="Requests to review" accent={data.pendingRequests.length > 0}
              to="/staff/appointments" state={{ status: 'pending' }} />
            <Stat num={data.todayAppointments.length} label="Appointments today" />
            <Stat num={data.stats.upcomingConfirmed} label="Upcoming confirmed" />
            <Stat num={data.stats.totalPatients} label="Patients on record" />
          </div>

          <div className="grid cols-2">
            <section className="card">
              <div className="card-title"><h2>Today's schedule</h2></div>
              {data.todayAppointments.length === 0
                ? <Empty>Nothing scheduled for today.</Empty>
                : data.todayAppointments.map((a) => <MiniRow key={a.id} a={a} />)}
            </section>

            <section className="card">
              <div className="card-title">
                <h2>Waiting for review</h2>
                {data.pendingRequests.length > 0 && <Link className="small" to="/staff/appointments" state={{ status: 'pending' }}>Review →</Link>}
              </div>
              {data.pendingRequests.length === 0
                ? <Empty>You're all caught up.</Empty>
                : data.pendingRequests.map((a) => <MiniRow key={a.id} a={a} showDate />)}
            </section>
          </div>

          <section className="card">
            <div className="card-title"><h2>This month</h2></div>
            <div className="stat-strip" style={{ marginTop: 8 }}>
              <div><div className="num">{data.stats.month.total}</div><div className="label">Bookings</div></div>
              <div><div className="num">{data.stats.month.completed}</div><div className="label">Completed</div></div>
              <div><div className="num">{data.stats.month.cancelled}</div><div className="label">Cancelled</div></div>
              <div><div className="num">{data.stats.month.no_show}</div><div className="label">No-shows</div></div>
            </div>
            {user.isLeadDoctor && data.byService && (
              <div style={{ marginTop: 24 }}>
                <h3>Bookings by service</h3>
                <p className="muted small">Not counting cancelled appointments.</p>
                {data.byService.map((s) => {
                  const max = Math.max(1, ...data.byService.map((x) => x.count));
                  return (
                    <div key={s.serviceId} className="bar-row">
                      <span>{s.name}</span>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${(s.count / max) * 100}%` }} /></div>
                      <strong className="right">{s.count}</strong>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
