import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { api } from '../services/api.js';
import { CLINIC } from '../lib/clinic.js';
import { DAY_NAMES, fmtTime } from '../lib/format.js';
import { Spinner } from '../components/ui.jsx';

export default function Home() {
  const { user } = useAuth();
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const hours = useAsync(async () => (await api.get('/schedules')).data, []);

  const bookTo = user ? (user.role === 'patient' ? '/book' : '/staff/appointments') : '/register';

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <h1>Healthy smiles, booked in minutes.</h1>
            <p className="lead">{CLINIC.tagline}. Choose your service, pick a time that works for you, and the clinic will confirm your appointment.</p>
            <div className="row">
              <Link className="btn" to={bookTo}>{user ? 'Book an appointment' : 'Create account & book'}</Link>
              {!user && <Link className="btn secondary" to="/login">Log in</Link>}
            </div>
          </div>
          <div className="card hero-card">
            <img src="/logo.png" alt="Save & Smile Dental Centre logo" />
            <p className="muted">{CLINIC.dentist}</p>
          </div>
        </div>
      </section>

      <main className="container page stack">
        <section aria-labelledby="services-title">
          <h2 id="services-title">Our services</h2>
          {services.loading && <Spinner />}
          {services.error && <p className="muted">Services could not be loaded right now.</p>}
          {services.data && (
            <div className="grid cols-3">
              {services.data.map((s) => (
                <div className="card service-card" key={s.id}>
                  <h3>{s.name}</h3>
                  <p className="muted">{s.description}</p>
                  <span className="status confirmed">About {s.durationMinutes} min</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="grid cols-2" aria-label="Clinic information">
          <div className="card">
            <h2>Clinic hours</h2>
            {hours.loading && <Spinner />}
            {hours.data && (
              <table className="hours-table"><tbody>
                {hours.data.map((d) => (
                  <tr key={d.dayOfWeek}>
                    <td><strong>{DAY_NAMES[d.dayOfWeek]}</strong></td>
                    <td>{d.isOpen ? `${fmtTime(d.openTime)} – ${fmtTime(d.closeTime)}` : 'Closed'}
                      {d.isOpen && d.breakStart && <span className="muted small"> (break {fmtTime(d.breakStart)}–{fmtTime(d.breakEnd)})</span>}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
            <p className="muted small">All times are Philippine time. Holidays may be closed; unavailable dates will not appear when booking.</p>
          </div>
          <div className="card">
            <h2>Find us</h2>
            {CLINIC.branches.map((b) => (
              <div key={b.name} style={{ marginBottom: 12 }}>
                <strong>{b.name}</strong>
                <div>{b.address}</div>
                <div className="muted">{b.phone}</div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container">
          <h3>{CLINIC.name}</h3>
          <p>{CLINIC.hoursText}. Appointment requests are confirmed by the clinic; the clinic may contact you to adjust your schedule.</p>
        </div>
      </footer>
    </>
  );
}
