import { Link, useLocation } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { Alert, Empty, Spinner, Toast } from '../../components/ui.jsx';
import AppointmentRow from '../../components/AppointmentRow.jsx';

export default function PatientDashboard() {
  const { user, ownRecord } = useAuth();
  const location = useLocation();
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/dashboard/patient')).data, []);
  const [toast, notify] = useToast();

  return (
    <main className="container page stack">
      <div className="page-header banner">
        <div><p className="eyebrow">Your appointments</p><h1>Hello, {user.name.split(' ')[0]}</h1><p>Everything you have booked with Save &amp; Smile, in one place.</p></div>
      </div>

      {location.state && location.state.welcome && (
        <Alert type="success">Your email is confirmed and you are signed in. Welcome to Save &amp; Smile!</Alert>
      )}
      {ownRecord && !ownRecord.identityVerifiedAt && (
        <Alert type="info">
          <strong>Bring a valid ID on your first visit.</strong> Your patient record is pending until the front desk checks your ID
          (for children: a birth certificate). You can book now; this only takes a moment at check-in.
        </Alert>
      )}
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>

      {data && (
        <>
          {data.unreadNotifications > 0 && (
            <Alert type="info">You have {data.unreadNotifications} unread update(s). <Link to="/notifications">View notifications</Link></Alert>
          )}
          <section className="card">
            <div className="card-title"><h2>Upcoming</h2></div>
            {data.upcoming.length === 0
              ? <Empty>No upcoming appointments. <Link to="/book">Book one now</Link>.</Empty>
              : data.upcoming.map((a) => <AppointmentRow key={a.id} appointment={a} onChanged={reload} notify={notify} />)}
          </section>
          <section className="card">
            <div className="card-title"><h2>History</h2></div>
            {data.history.length === 0
              ? (
                <Empty>
                  No past appointments yet.
                  <span className="muted small" style={{ display: 'block', marginTop: 6 }}>
                    Visited the clinic before, or lost access to an old account? Tell the front desk at your next visit and bring a valid ID. They will move your patient record, past visits and family to this account.
                  </span>
                </Empty>
              )
              : data.history.map((a) => <AppointmentRow key={a.id} appointment={a} onChanged={reload} notify={notify} />)}
          </section>
        </>
      )}
      <Toast toast={toast} />
    </main>
  );
}
