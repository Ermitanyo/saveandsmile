import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { api } from '../services/api.js';
import { CLINIC } from '../lib/clinic.js';
import { DAY_NAMES, fmtTime, peso, todayManila } from '../lib/format.js';
import { Spinner } from '../components/ui.jsx';

// Day of the week in Manila (0 = Sunday), used to highlight today's hours.
const todayDow = () => new Date(`${todayManila()}T12:00:00Z`).getUTCDay();
const hoursText = (d) => (d.isOpen ? `${fmtTime(d.openTime)} – ${fmtTime(d.closeTime)}` : 'Closed');

export default function Home() {
  const { user } = useAuth();
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const hours = useAsync(async () => (await api.get('/schedules')).data, []);

  const bookTo = user ? (user.role === 'patient' ? '/book' : '/staff/appointments') : '/register';
  const dow = todayDow();
  const today = hours.data?.find((d) => d.dayOfWeek === dow);

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <p className="eyebrow">{CLINIC.tagline}</p>
            <h1>Gentle dental care, <em>booked in minutes.</em></h1>
            <p className="lead">Choose a service, pick a time that suits you, and we will confirm your visit. No phone calls or waiting for a reply on chat.</p>
            <div className="row">
              <Link className="btn large" to={bookTo}>{user ? 'Book an appointment' : 'Book your visit'}</Link>
              {!user && <Link className="btn large secondary" to="/login">I have an account</Link>}
            </div>
            <ul className="hero-points">
              <li>Real-time availability</li>
              <li>Book for your family</li>
              <li>Updates on every change</li>
            </ul>
          </div>

          <aside className="card info-card" aria-label="Visit us">
            <dl>
              <div>
                <dt>Today</dt>
                <dd>{today
                  ? <><span className="open-dot" aria-hidden="true" />{hoursText(today)}</>
                  : <span className="muted">Loading hours…</span>}</dd>
              </div>
              {CLINIC.branches.map((b) => (
                <div key={b.name}>
                  <dt>{b.name}</dt>
                  <dd>{b.address}<div className="muted small">{b.phone}</div></dd>
                </div>
              ))}
              <div>
                <dt>Dentists</dt>
                <dd>{CLINIC.dentist}</dd>
              </div>
            </dl>
          </aside>
        </div>
      </section>

      <main>
        <section className="section" aria-labelledby="services-title">
          <div className="container">
            <div className="section-head">
              <h2 id="services-title">Our services</h2>
              <p className="muted">Times are estimates. Your dentist will confirm the treatment plan during your visit.</p>
            </div>
            {services.loading && <Spinner />}
            {services.error && <p className="muted">Services could not be loaded right now. Please refresh the page.</p>}
            {services.data && (
              <div className="grid cols-3">
                {services.data.map((s) => (
                  <article className="card service-card" key={s.id}>
                    <h3>{s.name}</h3>
                    <p>{s.description}</p>
                    <div className="service-meta">
                      <span>About {s.durationMinutes} min</span>
                      {s.price != null && <span>from <strong>{peso(s.price)}</strong></span>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="section" aria-labelledby="hours-title">
          <div className="container grid cols-2">
            <div className="card">
              <h2 id="hours-title">Clinic hours</h2>
              {hours.loading && <Spinner />}
              {hours.data && (
                <table className="hours-table"><tbody>
                  {hours.data.map((d) => (
                    <tr key={d.dayOfWeek} className={d.dayOfWeek === dow ? 'today' : undefined}>
                      <td>{DAY_NAMES[d.dayOfWeek]}{d.dayOfWeek === dow && ' (today)'}</td>
                      <td>{hoursText(d)}{d.isOpen && d.breakStart && <span className="muted small"> · break {fmtTime(d.breakStart)}–{fmtTime(d.breakEnd)}</span>}</td>
                    </tr>
                  ))}
                </tbody></table>
              )}
              <p className="muted small" style={{ marginTop: 12 }}>Philippine time. On holidays the clinic may be closed; closed dates do not appear when booking.</p>
            </div>
            <div className="card">
              <h2>How booking works</h2>
              <ol className="muted" style={{ paddingLeft: 18, margin: '8px 0 0', lineHeight: 1.9 }}>
                <li>Create an account (parents can add their children).</li>
                <li>Choose a dentist, a service and a free time.</li>
                <li>The clinic confirms your request. You will see the update in the app.</li>
                <li>Come in on the day. Minors must come with a parent or guardian.</li>
              </ol>
              <Link className="btn secondary" style={{ marginTop: 16 }} to={bookTo}>Get started</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <img src="/logo-wide.png" alt="Save & Smile Dental Centre" />
          <span>{CLINIC.hoursText} · Appointment requests are confirmed by the clinic.</span>
        </div>
      </footer>
    </>
  );
}
