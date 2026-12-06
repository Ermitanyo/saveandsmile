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
  const family = useAsync(async () => (await api.get('/family')).data, []);
  const [recordId, setRecordId] = useState(location.state?.recordId ? String(location.state.recordId) : '');
  const [doctorId, setDoctorId] = useState('');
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
  const step = !forId ? 1 : !doctorId ? 2 : !serviceId ? 3 : !slot.startTime ? 4 : 5;

  const reset = () => { setBooked(null); setRecordId(''); setDoctorId(''); setServiceId(''); setSlot(EMPTY_SLOT); setNotes(''); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/appointments', {
        patientRecordId: Number(forId), doctorId, serviceId: Number(serviceId), date: slot.date, startTime: slot.startTime, notes: notes || undefined,
      });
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
    const awaitingPayment = fee.canPayOnline;
    return (
      <main className="container page" style={{ maxWidth: 640 }}>
        <div className="card stack">
          <h1>{awaitingPayment ? 'Almost done: pay the booking fee' : 'Request sent!'}</h1>
          {awaitingPayment ? (
            <Alert type="warn">
              We are holding this time for you until <strong>{holdTime}</strong>. Pay the {peso(fee.amount)} booking fee to confirm it.
              If it is not paid by then, the time is released for other patients.
            </Alert>
          ) : (
            <Alert type="success">Your appointment request was saved. You can follow its status under My appointments.</Alert>
          )}
          <p><strong>{booked.service.name}</strong> for {booked.patientName} with {booked.doctorName}<br />{fmtDate(booked.date)} at {fmtTime(booked.startTime)}</p>
          {booked.checkoutError && <Alert>{booked.checkoutError} You can try again with the button below or from My appointments.</Alert>}
          <div className="row">
            {awaitingPayment && <FeeActions appointment={booked} notify={() => {}} onChanged={() => navigate('/dashboard')} />}
            <Link className={awaitingPayment ? 'btn secondary' : 'btn'} to="/dashboard">{awaitingPayment ? 'Pay later (before the hold ends)' : 'View my appointments'}</Link>
            {!awaitingPayment && <button className="btn secondary" type="button" onClick={reset}>Book another</button>}
          </div>
          {awaitingPayment && <p className="muted small">Pay {peso(fee.amount)} on Xendit's secure page. When you come back here, we check the payment automatically. The fee is not refunded for late cancellations or no-shows.</p>}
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
            <p className="muted small">Booking for your child? <Link to="/family">Add them under My family</Link> first.</p>
          </div>

          {forId && (
            <div className="card">
              <h2>2. Choose a doctor</h2>
              <DoctorPicker value={doctorId} onChange={(v) => { setDoctorId(v); setSlot(EMPTY_SLOT); }} />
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
                {doctorId === 'any' ? 'First available doctor (assigned when you book)' : 'With the doctor you chose'}</p>
              <Field id="notes" label="Reason for the visit (optional)" hint="For example: tooth pain on the lower left side.">
                <textarea id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <Alert>{error}</Alert>
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send appointment request'}</button>
            </div>
          )}
          {!slot.startTime && error && <Alert>{error}</Alert>}
        </form>
      )}
    </main>
  );
}
