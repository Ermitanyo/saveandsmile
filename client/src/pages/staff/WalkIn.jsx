import { useEffect, useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fmtTime, todayManila } from '../../lib/format.js';
import { Alert, Field, Spinner } from '../../components/ui.jsx';
import PatientPicker from '../../components/PatientPicker.jsx';

const EMPTY = { patient: null, serviceId: '', doctorId: '', startTime: '', notes: '', doctorAgreed: false, guardianPresent: false, isEmergency: false };

// Age in whole years on today's date (Manila), to know if a parent or guardian must be present.
function isMinor(birthDate) {
  if (!birthDate) return false;
  const [y, m, d] = todayManila().split('-').map(Number);
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const age = y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
  return age < 18;
}

// The walk-in form: find the patient, pick service and doctor, see that doctor's free times today.
// Room left: send the request to the doctor (they accept it) or check in now if the doctor already agreed.
// No free time: add them to today's wait list.
// Used in the calendar's "+ New booking" window (Walk-in) and by "Book now" on the wait list.
//   entry      a wait-list entry to book (fills the form in)
//   doctorId   preselect a doctor (e.g. the calendar column that was clicked)
//   onSaved(message)  called after saving
export function WalkInForm({ entry = null, doctorId = '', onSaved, onCancel }) {
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  const [form, setForm] = useState(entry
    ? { ...EMPTY, patient: entry.patient, serviceId: String(entry.serviceId), doctorId: String(entry.doctorId), isEmergency: entry.isEmergency, notes: entry.note || '' }
    : { ...EMPTY, doctorId: doctorId ? String(doctorId) : '' });
  const [slots, setSlots] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  // The chosen doctor's free start times for the rest of today.
  useEffect(() => {
    setSlots(null);
    if (!form.serviceId || !form.doctorId) return;
    const now = new Date();
    api.get(`/availability/slots${qs({ serviceId: form.serviceId, date: todayManila(), doctorId: form.doctorId })}`)
      .then((res) => setSlots(res.data.slots.filter((s) => new Date(s.endAt) > now)))
      .catch((e) => setError(e.message));
  }, [form.serviceId, form.doctorId]);

  const minor = form.patient && isMinor(form.patient.birthDate);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/appointments/walk-in', {
        patientRecordId: form.patient.id, serviceId: Number(form.serviceId), doctorId: Number(form.doctorId), startTime: form.startTime,
        notes: form.notes || undefined, doctorAgreed: form.doctorAgreed, guardianPresent: form.guardianPresent, isEmergency: form.isEmergency,
      });
      if (entry) await api.patch(`/waitlist/${entry.id}`, { status: 'booked', appointmentId: res.data.id });
      onSaved(res.message || 'Walk-in saved');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const addToWaitlist = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/waitlist', {
        patientRecordId: form.patient.id, serviceId: Number(form.serviceId), doctorId: Number(form.doctorId),
        isEmergency: form.isEmergency, note: form.notes || undefined,
      });
      onSaved('Added to today\'s wait list');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <PatientPicker id="wi-search" value={form.patient} onChange={(p) => set({ patient: p })} />

      {form.patient && (
        <>
          <div className="form-grid">
            <Field id="wi-service" label="Service">
              <select id="wi-service" value={form.serviceId} onChange={(e) => set({ serviceId: e.target.value, startTime: '' })}>
                <option value="">Select a service…</option>
                {(services.data || []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.durationMinutes} min)</option>)}
              </select>
            </Field>
            <Field id="wi-doctor" label="Doctor">
              <select id="wi-doctor" value={form.doctorId} onChange={(e) => set({ doctorId: e.target.value, startTime: '' })}>
                <option value="">Choose a doctor…</option>
                {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
          </div>

          {form.serviceId && form.doctorId && (
            <div>
              <h3 className="h-small">Free times today</h3>
              {!slots && <Spinner label="Checking free times" />}
              {slots && slots.length === 0 && <Alert type="warn">This doctor is fully booked for the rest of today. Add the patient to the wait list, or choose another doctor.</Alert>}
              {slots && slots.length > 0 && (
                <div className="slots" role="group" aria-label="Free times today">
                  {slots.map((s) => (
                    <button key={s.startTime} type="button" className={`slot${form.startTime === s.startTime ? ' selected' : ''}`} aria-pressed={form.startTime === s.startTime} onClick={() => set({ startTime: s.startTime })}>
                      {fmtTime(s.startTime)}
                    </button>
                  ))}
                </div>
              )}
              {slots && form.startTime && slots.find((s) => s.startTime === form.startTime) && (
                <p className="slot-chosen">Visit: <strong>{fmtTime(form.startTime)} – {fmtTime(slots.find((s) => s.startTime === form.startTime).endTime)}</strong></p>
              )}
            </div>
          )}

          <Field id="wi-notes" label="Reason for visit (optional)">
            <input id="wi-notes" type="text" maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={form.isEmergency} onChange={(e) => set({ isEmergency: e.target.checked })} />
            Emergency (pain, swelling, bleeding): the doctor sees it first
          </label>
          <label className="check">
            <input type="checkbox" checked={form.doctorAgreed} onChange={(e) => set({ doctorAgreed: e.target.checked })} />
            The doctor already agreed: check the patient in now
          </label>
          {form.doctorAgreed && minor && (
            <label className="check">
              <input type="checkbox" checked={form.guardianPresent} onChange={(e) => set({ guardianPresent: e.target.checked })} />
              A parent or guardian is here with this minor
            </label>
          )}
          {!form.doctorAgreed && <p className="muted small">The walk-in is saved as <strong>Pending</strong> and waits for the doctor&apos;s approval. Only the chosen doctor can accept it.</p>}
        </>
      )}
      <Alert>{error}</Alert>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {onCancel && <button type="button" className="btn secondary" onClick={onCancel} disabled={busy}>Cancel</button>}
        {form.patient && !entry && (
          <button type="button" className="btn secondary" onClick={addToWaitlist} disabled={busy || !form.serviceId || !form.doctorId}>
            Add to wait list
          </button>
        )}
        <button type="button" className="btn" onClick={submit}
          disabled={busy || !form.patient || !form.serviceId || !form.doctorId || !form.startTime || (form.doctorAgreed && minor && !form.guardianPresent)}>
          {busy ? 'Saving…' : form.doctorAgreed ? 'Check in now' : 'Send to the doctor for approval'}
        </button>
      </div>
    </div>
  );
}

// Today's wait list (walk-ins who could not be fitted in yet), shown on the Appointments page.
// "Book now" opens New booking as a walk-in with the details filled in.
export default function WaitList({ onBook, refreshKey = 0, notify }) {
  const waitlist = useAsync(async () => (await api.get('/waitlist')).data, [refreshKey]);

  const markLeft = async (id) => {
    try {
      await api.patch(`/waitlist/${id}`, { status: 'left' });
      notify('Removed from the wait list');
      waitlist.reload();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const waiting = (waitlist.data || []).filter((w) => w.status === 'waiting');

  return (
    <section className="card">
      <div className="card-title"><h2>Today&apos;s wait list{waiting.length ? ` (${waiting.length})` : ''}</h2></div>
      {waitlist.loading && !waitlist.data && <Spinner />}
      <Alert>{waitlist.error && waitlist.error.message}</Alert>
      {waitlist.data && waiting.length === 0 && (
        <p className="muted small">Nobody is waiting. When a doctor is full, add the walk-in to the wait list from <strong>+ New booking → Walk-in</strong>.</p>
      )}
      {waiting.map((w) => (
        <div key={w.id} className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
          <div>
            <strong>{w.patient?.fullName}</strong>{w.isEmergency && <span className="chip emergency">Emergency</span>}
            <div className="muted small">{w.service?.name} · {w.doctorName}{w.note ? ` · ${w.note}` : ''}{w.patient?.phone ? <> · <a href={`tel:${w.patient.phone}`}>{w.patient.phone}</a></> : ''}</div>
          </div>
          <div className="row">
            <button type="button" className="btn small" onClick={() => onBook(w)}>Book now</button>
            <button type="button" className="btn small ghost" onClick={() => markLeft(w.id)}>Left</button>
          </div>
        </div>
      ))}
    </section>
  );
}
