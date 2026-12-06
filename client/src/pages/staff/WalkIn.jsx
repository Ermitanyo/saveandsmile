import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { fmtTime, todayManila } from '../../lib/format.js';
import { Alert, Empty, Field, Spinner, Toast } from '../../components/ui.jsx';

const EMPTY = { patient: null, serviceId: '', doctorId: '', startTime: '', notes: '', doctorAgreed: false, guardianPresent: false, isEmergency: false };

// Age in whole years on today's date (Manila), to know if a parent or guardian must be present.
function isMinor(birthDate) {
  if (!birthDate) return false;
  const [y, m, d] = todayManila().split('-').map(Number);
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const age = y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
  return age < 18;
}

// Find a patient by name or phone (new patients are registered on the Patients page first).
function PatientSearch({ onPick }) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => {
      api.get(`/patients${qs({ search })}`).then((res) => setRows(res.data.slice(0, 8))).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [search]);
  return (
    <div>
      <Field id="wi-search" label="Find patient" hint="Search by name or phone.">
        <input id="wi-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      {rows.length === 0 && <p className="muted small">No matching patients.</p>}
      {rows.map((p) => (
        <button key={p.id} type="button" className="btn secondary small" style={{ margin: '0 6px 6px 0' }} onClick={() => onPick(p)}>
          {p.fullName} {p.phone ? `· ${p.phone}` : ''}
        </button>
      ))}
      <p className="muted small">New patient? <Link to="/staff/patients" state={{ register: true }}>Register them on the Patients page</Link>, then come back here.</p>
    </div>
  );
}

// Walk-in patients: find or register, pick service and doctor, see that doctor's free times today,
// then send the request to the doctor (they accept it) or check in right away if the doctor already
// agreed. No free time: add them to today's wait list.
export default function WalkIn() {
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  const waitlist = useAsync(async () => (await api.get('/waitlist')).data, []);
  const [form, setForm] = useState(EMPTY);
  const [slots, setSlots] = useState(null);
  const [waitEntryId, setWaitEntryId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, notify] = useToast();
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
  const reset = () => { setForm(EMPTY); setWaitEntryId(null); setError(''); };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/appointments/walk-in', {
        patientRecordId: form.patient.id, serviceId: Number(form.serviceId), doctorId: Number(form.doctorId), startTime: form.startTime,
        notes: form.notes || undefined, doctorAgreed: form.doctorAgreed, guardianPresent: form.guardianPresent, isEmergency: form.isEmergency,
      });
      if (waitEntryId) await api.patch(`/waitlist/${waitEntryId}`, { status: 'booked', appointmentId: res.data.id });
      notify(res.message || 'Walk-in saved');
      reset();
      waitlist.reload();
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
      notify('Added to today\'s wait list');
      reset();
      waitlist.reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const markLeft = async (id) => {
    try {
      await api.patch(`/waitlist/${id}`, { status: 'left' });
      waitlist.reload();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  // "Book now" from the wait list: fill in the form; the free times below show what opened up.
  const bookFromList = (w) => {
    setForm({ ...EMPTY, patient: w.patient, serviceId: String(w.serviceId), doctorId: String(w.doctorId), isEmergency: w.isEmergency, notes: w.note || '' });
    setWaitEntryId(w.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const waiting = (waitlist.data || []).filter((w) => w.status === 'waiting');

  return (
    <main className="container page stack">
      <div className="page-header"><div><h1>Walk-ins</h1><p>Patients at the desk without an appointment. The doctor decides whether to take them.</p></div></div>

      <section className="card stack">
        <h2>New walk-in{waitEntryId ? ' (from the wait list)' : ''}</h2>
        {!form.patient ? <PatientSearch onPick={(p) => set({ patient: p })} /> : (
          <div className="row between">
            <div><strong>{form.patient.fullName}</strong> <span className="muted">{form.patient.phone}</span>{minor && <span className="chip minor">Minor</span>}</div>
            <button type="button" className="btn secondary small" onClick={reset}>Change</button>
          </div>
        )}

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
                {slots && slots.length === 0 && <Alert type="warn">This doctor has no free time left today. Add the patient to the wait list, or choose another doctor.</Alert>}
                {slots && slots.length > 0 && (
                  <div className="slots" role="group" aria-label="Free times today">
                    {slots.map((s) => (
                      <button key={s.startTime} type="button" className={`slot${form.startTime === s.startTime ? ' selected' : ''}`} aria-pressed={form.startTime === s.startTime} onClick={() => set({ startTime: s.startTime })}>
                        {fmtTime(s.startTime)}
                      </button>
                    ))}
                  </div>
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
            <Alert>{error}</Alert>
            <div className="row">
              <button type="button" className="btn" onClick={submit}
                disabled={busy || !form.serviceId || !form.doctorId || !form.startTime || (form.doctorAgreed && minor && !form.guardianPresent)}>
                {busy ? 'Saving…' : form.doctorAgreed ? 'Check in now' : 'Send to the doctor'}
              </button>
              {!waitEntryId && (
                <button type="button" className="btn secondary" onClick={addToWaitlist} disabled={busy || !form.serviceId || !form.doctorId}>
                  Add to wait list
                </button>
              )}
            </div>
            {!form.doctorAgreed && <p className="muted small">The request appears under Appointments as a pending walk-in. Only the chosen doctor can accept it.</p>}
          </>
        )}
      </section>

      <section className="card">
        <div className="card-title"><h2>Today&apos;s wait list</h2></div>
        {waitlist.loading && !waitlist.data && <Spinner />}
        <Alert>{waitlist.error && waitlist.error.message}</Alert>
        {waitlist.data && waiting.length === 0 && <Empty>Nobody is waiting.</Empty>}
        {waiting.map((w) => (
          <div key={w.id} className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
            <div>
              <strong>{w.patient?.fullName}</strong>{w.isEmergency && <span className="chip emergency">Emergency</span>}
              <div className="muted small">{w.service?.name} · {w.doctorName}{w.note ? ` · ${w.note}` : ''}{w.patient?.phone ? <> · <a href={`tel:${w.patient.phone}`}>{w.patient.phone}</a></> : ''}</div>
            </div>
            <div className="row">
              <button type="button" className="btn small" onClick={() => bookFromList(w)}>Book now</button>
              <button type="button" className="btn small ghost" onClick={() => markLeft(w.id)}>Left</button>
            </div>
          </div>
        ))}
      </section>
      <Toast toast={toast} />
    </main>
  );
}
