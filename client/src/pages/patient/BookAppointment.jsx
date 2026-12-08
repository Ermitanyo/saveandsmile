import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fmtDate, fmtDateTimeFromIso, fmtTime, peso } from '../../lib/format.js';
import FeeActions from '../../components/FeeActions.jsx';
import { Alert, Field, Spinner } from '../../components/ui.jsx';
import SlotPicker from '../../components/SlotPicker.jsx';
import DoctorPicker from '../../components/DoctorPicker.jsx';

const EMPTY_SLOT = { date: '', startTime: '' };

export default function BookAppointment() {
  const location = useLocation();
  const navigate = useNavigate();
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const rules = useAsync(async () => (await api.get('/schedules/settings')).data, []);
  const family = useAsync(async () => (await api.get('/family')).data, []);
  const [recordId, setRecordId] = useState(location.state?.recordId ? String(location.state.recordId) : '');
  const [doctorId, setDoctorId] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [serviceId, setServiceId] = useState('');
  const [slot, setSlot] = useState(EMPTY_SLOT);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [booked, setBooked] = useState(null);

  const service = services.data?.find((s) => String(s.id) === String(serviceId));
  const people = (family.data || []).filter((e) => e.canBook);
  const blocked = (family.data || []).filter((e) => !e.canBook);
  // One person (no dependents): skip the question.
  const forId = recordId || (people.length === 1 ? String(people[0].record.id) : '');
  const person = people.find((e) => String(e.record.id) === forId);
  // The patient information form must be complete before booking (the server checks this too).
  const incomplete = Boolean(person && person.profileMissing && person.profileMissing.length);
  const step = !forId ? 1 : !doctorId ? 2 : !serviceId ? 3 : !slot.startTime ? 4 : 5;

  const reset = () => { setBooked(null); setRecordId(''); setDoctorId(''); setServiceId(''); setSlot(EMPTY_SLOT); setNotes(''); setAgreed(false); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/appointments', {
        patientRecordId: Number(forId), doctorId: Number(doctorId), serviceId: Number(serviceId), date: slot.date, startTime: slot.startTime,
        notes: notes || undefined, acceptTerms: agreed,
      });
      // Deposit due: go straight to Xendit's payment page (it sends the patient back on https).
      if (res.data.checkoutUrl) {
        window.location.assign(res.data.checkoutUrl);
        return;
      }
      setBooked(res.data);
    } catch (err) {
      setError(err.message);
      // The slot may have just been taken: clear the time so the list refreshes.
      if (err.code === 'SLOT_UNAVAILABLE') setSlot({ date: slot.date, startTime: '' });
    } finally {
      setBusy(false);
    }
  };

  if (booked) {
    const fee = booked.fee || {};
    const holdTime = fee.holdExpiresAt ? fmtDateTimeFromIso(fee.holdExpiresAt).split(', ').pop() : '';
    const awaitingPayment = fee.canPayOnline; // only when the payment page could not be opened
    return (
      <main className="container page" style={{ maxWidth: 640 }}>
        <div className="card stack">
          <h1>{awaitingPayment ? 'Almost done: pay the deposit' : 'Request sent!'}</h1>
          {awaitingPayment ? (
            <Alert type="warn">
              We are holding this time for you until <strong>{holdTime}</strong>. Pay the {peso(fee.amount)} deposit to confirm it.
              If it is not paid by then, the time is released for other patients.
            </Alert>
          ) : (
            <Alert type="success">Your appointment request was saved. You can follow its status under My appointments.</Alert>
          )}
          <p><strong>{booked.service.name}</strong> for {booked.patientName} with {booked.doctorName}<br />{fmtDate(booked.date)} at {fmtTime(booked.startTime)}</p>
          {booked.checkoutError && <Alert>{booked.checkoutError} Please try again with the button below.</Alert>}
          <div className="row">
            {awaitingPayment && <FeeActions appointment={booked} notify={() => {}} onChanged={() => navigate('/dashboard')} />}
            {!awaitingPayment && <Link className="btn" to="/dashboard">View my appointments</Link>}
            {!awaitingPayment && <button className="btn secondary" type="button" onClick={reset}>Book another</button>}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="container page">
      <div className="page-header"><div><h1>Book an appointment</h1><p>For you or your child: pick a doctor, a service, a date and a time.</p></div></div>
      <ol className="steps" aria-label="Booking steps">
        {['Who is this for?', 'Doctor', 'Service', 'Date & time', 'Review'].map((label, i) => (
          <li key={label} className={step > i + 1 ? 'done' : step === i + 1 ? 'current' : ''} aria-current={step === i + 1 ? 'step' : undefined}>{label}</li>
        ))}
      </ol>

      {(services.loading || family.loading) && <Spinner />}
      {services.error && <Alert>{services.error.message}</Alert>}
      {family.error && <Alert>{family.error.message}</Alert>}

      {services.data && family.data && (
        <form className="stack" onSubmit={submit}>
          <div className="card">
            <h2>1. Who is this appointment for?</h2>
            <div className="doctor-pick" role="group" aria-label="Patient">
              {people.map((e) => (
                <button key={e.record.id} type="button" aria-pressed={forId === String(e.record.id)}
                  onClick={() => { setRecordId(String(e.record.id)); setSlot(EMPTY_SLOT); }}>
                  <strong>{e.relation === 'self' ? 'Me' : e.record.fullName}</strong>
                  <span className="muted small">{e.relation === 'self' ? e.record.fullName : `${e.age} years old${e.isMinor ? ' · minor' : ''}`}</span>
                </button>
              ))}
            </div>
            {blocked.map((e) => <p key={e.record.id} className="muted small">{e.record.fullName}: {e.cannotBookReason}</p>)}
            <p className="muted small">Booking for your child or a family member who needs help? <Link to="/family">Add them under My family</Link> first.</p>
            {incomplete && (
              <Alert type="warn">
                Please complete {person.relation === 'self' ? 'your' : `${person.record.fullName}'s`} patient information form first
                ({person.profileMissing.map((m) => m.split(' (')[0].toLowerCase()).join(', ')}).{' '}
                <Link to={person.relation === 'self' ? '/profile' : '/family'}>{person.relation === 'self' ? 'Go to My profile' : 'Go to My family'}</Link>
              </Alert>
            )}
          </div>

          {forId && !incomplete && (
            <div className="card">
              <h2>2. Choose a doctor</h2>
              <DoctorPicker value={doctorId} onChange={(v, d) => { setDoctorId(v); setDoctorName(d.name); setSlot(EMPTY_SLOT); }} />
            </div>
          )}

          {forId && doctorId && (
            <div className="card">
              <h2>3. Choose a service</h2>
              <Field id="service" label="Dental service">
                <select id="service" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setSlot(EMPTY_SLOT); }} required>
                  <option value="">Select a service…</option>
                  {services.data.map((s) => <option key={s.id} value={s.id}>{s.name} (about {s.durationMinutes} min)</option>)}
                </select>
              </Field>
              {service?.description && <p className="muted">{service.description}</p>}
            </div>
          )}

          {forId && doctorId && serviceId && (
            <div className="card">
              <h2>4. Choose date and time</h2>
              <SlotPicker serviceId={serviceId} doctorId={doctorId} value={slot} onChange={setSlot} />
            </div>
          )}

          {slot.startTime && person && (
            <div className="card">
              <h2>5. Review and send</h2>
              <p><strong>{service.name}</strong> for <strong>{person.record.fullName}</strong><br />{fmtDate(slot.date)}, {fmtTime(slot.startTime)} (Philippine time)<br />
                With {doctorName}</p>
              <Field id="notes" label="Reason for the visit (optional)" hint="For example: tooth pain on the lower left side.">
                <textarea id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <BookingRules settings={rules.data} />
              <label className="check">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                I have read and agree to the booking rules above.
              </label>
              <Alert>{error}</Alert>
              <button className="btn" type="submit" disabled={busy || !agreed}>
                {busy ? 'Please wait…' : rules.data?.bookingFeeEnabled ? `Book and pay ${peso(rules.data.bookingFeeAmount)} deposit` : 'Send appointment request'}
              </button>
            </div>
          )}
          {!slot.startTime && error && <Alert>{error}</Alert>}
        </form>
      )}
    </main>
  );
}

// The clinic's booking rules, shown before the patient agrees (values come from Clinic settings).
function BookingRules({ settings: r }) {
  if (!r) return null;
  return (
    <div className="rules-box">
      <h3>Booking rules</h3>
      <ul>
        {Boolean(r.bookingFeeEnabled) && (
          <li>A <strong>{peso(r.bookingFeeAmount)} deposit</strong> is paid online now. It is <strong>deducted from your treatment bill</strong>. After you press Book, your chosen time is reserved for you for <strong>{r.holdMinutes} minutes</strong> so nobody else can take it while you pay. If the deposit is not paid within that time, the reservation ends and the time becomes free again.</li>
        )}
        <li><strong>No cancellations.</strong> If plans change, you can <strong>reschedule for free</strong> in the app up to {r.cancellationCutoffHours} hours before the visit (at most 2 times), or within 1 hour after booking. Later than that, please call the clinic.</li>
        <li>Please arrive on time. We wait <strong>{r.graceMinutes} minutes</strong>; after that the visit may be recorded as missed{r.bookingFeeEnabled ? ' and the deposit is not returned' : ''}.</li>
        <li>If the clinic has to cancel (for example the dentist is sick or a typhoon closes the clinic), you get the full deposit back.</li>
        <li>Repeated missed visits may pause online booking; you can still book by calling the clinic.</li>
      </ul>
    </div>
  );
}
