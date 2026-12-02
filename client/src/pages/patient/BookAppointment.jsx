import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fmtDate, fmtTime } from '../../lib/format.js';
import { Alert, Field, Spinner } from '../../components/ui.jsx';
import SlotPicker from '../../components/SlotPicker.jsx';

export default function BookAppointment() {
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const [serviceId, setServiceId] = useState('');
  const [slot, setSlot] = useState({ date: '', startTime: '' });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [booked, setBooked] = useState(null);

  const service = services.data?.find((s) => String(s.id) === String(serviceId));
  const step = !serviceId ? 1 : !slot.startTime ? 2 : 3;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/appointments', { serviceId: Number(serviceId), date: slot.date, startTime: slot.startTime, notes: notes || undefined });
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
    return (
      <main className="container page" style={{ maxWidth: 640 }}>
        <div className="card stack">
          <h1>Request sent!</h1>
          <Alert type="success">Your appointment request was saved. The clinic will review and confirm it. You can follow its status under My Appointments.</Alert>
          <p><strong>{booked.service.name}</strong><br />{fmtDate(booked.date)} at {fmtTime(booked.startTime)}</p>
          <div className="row">
            <Link className="btn" to="/dashboard">View my appointments</Link>
            <button className="btn secondary" type="button" onClick={() => { setBooked(null); setServiceId(''); setSlot({ date: '', startTime: '' }); setNotes(''); }}>Book another</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="container page">
      <div className="page-header"><div><h1>Book an appointment</h1><p>Pick a service, a date and a time. The clinic confirms every request.</p></div></div>
      <ol className="steps" aria-label="Booking steps">
        <li className={step > 1 ? 'done' : 'current'}>1. Service</li>
        <li className={step > 2 ? 'done' : step === 2 ? 'current' : ''}>2. Date &amp; time</li>
        <li className={step === 3 ? 'current' : ''}>3. Confirm</li>
      </ol>

      {services.loading && <Spinner />}
      {services.error && <Alert>{services.error.message}</Alert>}

      {services.data && (
        <form className="stack" onSubmit={submit}>
          <div className="card">
            <h2>1. Choose a service</h2>
            <Field id="service" label="Dental service">
              <select id="service" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setSlot({ date: '', startTime: '' }); }} required>
                <option value="">Select a service…</option>
                {services.data.map((s) => <option key={s.id} value={s.id}>{s.name} (about {s.durationMinutes} min)</option>)}
              </select>
            </Field>
            {service?.description && <p className="muted">{service.description}</p>}
          </div>

          {serviceId && (
            <div className="card">
              <h2>2. Choose date and time</h2>
              <SlotPicker serviceId={serviceId} value={slot} onChange={setSlot} />
            </div>
          )}

          {slot.startTime && (
            <div className="card">
              <h2>3. Review and send</h2>
              <p><strong>{service.name}</strong><br />{fmtDate(slot.date)}, {fmtTime(slot.startTime)} (Philippine time)</p>
              <Field id="notes" label="Anything the dentist should know? (optional)" hint="For example: tooth pain on the lower left side.">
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
