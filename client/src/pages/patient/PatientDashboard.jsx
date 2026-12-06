import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { Alert, Empty, Spinner, Toast } from '../../components/ui.jsx';
import AppointmentRow from '../../components/AppointmentRow.jsx';

export default function PatientDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/dashboard/patient')).data, []);
  const [toast, notify] = useToast();

  return (
    <main className="container page stack">
      <div className="page-header banner">
        <div><p className="eyebrow">Your appointments</p><h1>Hello, {user.name.split(' ')[0]}</h1><p>Everything you have booked with Save &amp; Smile, in one place.</p></div>
      </div>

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
            <p className="muted small" style={{ marginTop: 12 }}>“Pending” means it is not confirmed yet (deposit not paid, or waiting for the clinic). Appointments cannot be cancelled online; you can reschedule for free until 24 hours before your visit. After that, please call the clinic.</p>
          </section>
          <section className="card">
            <div className="card-title"><h2>History</h2></div>
            {data.history.length === 0
              ? <Empty>No past appointments yet.</Empty>
              : data.history.map((a) => <AppointmentRow key={a.id} appointment={a} onChanged={reload} notify={notify} />)}
          </section>
        </>
      )}
      <Toast toast={toast} />
    </main>
  );
}
