import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { STATUS_LABELS, fmtDate, fmtTime, todayManila } from '../../lib/format.js';
import { Alert, Empty, Field, Modal, Spinner, Toast } from '../../components/ui.jsx';
import AppointmentRow from '../../components/AppointmentRow.jsx';
import SlotPicker from '../../components/SlotPicker.jsx';
import PatientPicker from '../../components/PatientPicker.jsx';
import AppointmentCalendar from '../../components/calendar/AppointmentCalendar.jsx';
import WaitList, { WalkInForm } from './WalkIn.jsx';
import { useAuth } from '../../hooks/AuthContext.jsx';

// Default list: every status except expired (unpaid bookings that ran out of time).
// Expired ones stay in the patient's file (Patients → open a patient → Appointments → History).
const ACTIVE = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'];

// "+ New booking" (or a click on the calendar). Two kinds:
//   Phone booking: a patient who called, any date; confirmed straight away.
//   Walk-in: a patient at the desk, today only; the doctor approves it (or it goes on the wait list if full).
// initial = { date, doctorId } from the calendar spot that was clicked (both optional),
// or { entry } from "Book now" on the wait list (opens as a walk-in).
function NewBookingModal({ initial = {}, onClose, onBooked }) {
  const today = todayManila();
  const walkInAllowed = !initial.date || initial.date === today;
  const [kind, setKind] = useState(initial.entry ? 'walkin' : 'phone');
  return (
    <Modal title="New booking" onClose={onClose} wide>
      <div className="seg kind-switch" role="tablist" aria-label="Kind of booking">
        <button type="button" role="tab" aria-selected={kind === 'phone'} aria-pressed={kind === 'phone'} onClick={() => setKind('phone')}>
          Phone booking
        </button>
        <button type="button" role="tab" aria-selected={kind === 'walkin'} aria-pressed={kind === 'walkin'} disabled={!walkInAllowed}
          onClick={() => setKind('walkin')} title={walkInAllowed ? '' : 'Walk-ins are for today only'}>
          Walk-in (today)
        </button>
      </div>
      {kind === 'phone' && <PhoneBookingForm initial={initial} onClose={onClose} onBooked={onBooked} />}
      {kind === 'walkin' && (
        <>
          <p className="muted small">A patient at the desk right now. Pick the doctor to see if they still have free time today. If there is room, the walk-in is sent to the doctor for approval; if they are full, add the patient to the wait list.</p>
          <WalkInForm entry={initial.entry || null} doctorId={initial.doctorId} onSaved={onBooked} onCancel={onClose} />
        </>
      )}
    </Modal>
  );
}

function PhoneBookingForm({ initial, onClose, onBooked }) {
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  const [patient, setPatient] = useState(null);
  const [serviceId, setServiceId] = useState('');
  const [doctorId, setDoctorId] = useState(initial.doctorId ? String(initial.doctorId) : '');
  const [slot, setSlot] = useState({ date: initial.date || '', startTime: '' });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/appointments', { patientRecordId: patient.id, doctorId: Number(doctorId), source: 'phone', serviceId: Number(serviceId), date: slot.date, startTime: slot.startTime, notes: notes || undefined });
      onBooked('Appointment booked and confirmed');
    } catch (e) {
      setError(e.message);
      if (e.code === 'SLOT_UNAVAILABLE') setSlot({ date: slot.date, startTime: '' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="muted small">For a patient who called. It is confirmed straight away; the deposit is paid at the desk.</p>
      <div className="stack">
        <PatientPicker id="nb-search" value={patient} onChange={setPatient} />

        {patient && (
          <>
            <div className="form-grid">
            <Field id="nb-service" label="Service">
              <select id="nb-service" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setSlot({ date: slot.date, startTime: '' }); }}>
                <option value="">Select a service…</option>
                {(services.data || []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.durationMinutes} min)</option>)}
              </select>
            </Field>
            <Field id="nb-doctor" label="Doctor">
              <select id="nb-doctor" value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setSlot({ date: slot.date, startTime: '' }); }}>
                <option value="">Choose a doctor…</option>
                {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            </div>
            {serviceId && doctorId && <SlotPicker serviceId={serviceId} doctorId={doctorId} value={slot} onChange={setSlot} />}
            <Field id="nb-notes" label="Notes (optional)">
              <input id="nb-notes" type="text" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </>
        )}
        <Alert>{error}</Alert>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn" onClick={submit} disabled={busy || !patient || !serviceId || !doctorId || !slot.startTime}>
          {busy ? 'Booking…' : 'Book (confirmed)'}
        </button>
      </div>
    </>
  );
}

export default function Appointments() {
  const location = useLocation();
  const { can } = useAuth();
  // The dashboard can open this page already filtered (e.g. "pending" requests to review).
  // 'active' = everything except expired unpaid bookings.
  const [filters, setFilters] = useState({ status: location.state?.status || 'active', from: todayManila(), to: '', search: '', doctorId: '' });
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  const [applied, setApplied] = useState(filters);
  const [showNew, setShowNew] = useState(null); // null = closed, otherwise { date, doctorId } to start from
  // Calendar board by default; the list keeps search and status filters. A dashboard link with a
  // status filter (e.g. "pending") opens the list.
  const [tab, setTab] = useState(location.state?.status ? 'list' : 'calendar');
  const [calendarKey, setCalendarKey] = useState(0); // bumped after a new booking to reload the board
  const [toast, notify] = useToast();

  const { data, loading, error, reload } = useAsync(
    async () => (await api.get(`/appointments${qs({ status: applied.status === 'active' ? ACTIVE.join(',') : applied.status, from: applied.from, to: applied.to, search: applied.search, doctorId: applied.doctorId, order: applied.from ? 'asc' : 'desc' })}`)).data,
    [applied]
  );

  const set = (field) => (e) => setFilters({ ...filters, [field]: e.target.value });
  const apply = (e) => { e.preventDefault(); setApplied(filters); };
  const clear = () => { const f = { status: 'active', from: '', to: '', search: '', doctorId: '' }; setFilters(f); setApplied(f); };
  const closeNew = () => setShowNew(null);

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Appointments</h1><p>Review requests, confirm, reschedule and record outcomes. Click an appointment to act on it.</p></div>
        <div className="seg" role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={tab === 'calendar'} aria-pressed={tab === 'calendar'} onClick={() => setTab('calendar')}>Calendar</button>
          <button type="button" role="tab" aria-selected={tab === 'list'} aria-pressed={tab === 'list'} onClick={() => setTab('list')}>List &amp; search</button>
        </div>
      </div>

      {tab === 'calendar' && <AppointmentCalendar refreshKey={calendarKey} doctors={doctors.data} notify={notify} actionLabel="+ New booking" onAction={() => setShowNew({})}
        onEmptyClick={(date, doctorId) => setShowNew({ date, doctorId })}
        hint="Click an empty spot on any day (Day, Week or Month) to book for that day. Day view also fills in the doctor of that column. Walk-ins: + New booking → Walk-in (today)." />}

      {tab === 'calendar' && can('appointments.manage') && (
        <WaitList refreshKey={calendarKey} notify={notify} onBook={(entry) => setShowNew({ entry, doctorId: entry.doctorId })} />
      )}

      {tab === 'list' && (<>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => setShowNew({})}>+ New booking</button>
      </div>

      <form className="card filter-card" onSubmit={apply}>
        <div className="filter-bar">
          <Field id="f-search" label="Search"><input id="f-search" type="search" placeholder="Name or phone" value={filters.search} onChange={set('search')} /></Field>
          <Field id="f-status" label="Status">
            <select id="f-status" value={filters.status} onChange={set('status')}>
              <option value="active">All except expired (unpaid)</option>
              <option value="">All statuses</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field id="f-doctor" label="Doctor">
            <select id="f-doctor" value={filters.doctorId} onChange={set('doctorId')}>
              <option value="">All doctors</option>
              {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field id="f-from" label="From"><input id="f-from" type="date" value={filters.from} onChange={set('from')} /></Field>
          <Field id="f-to" label="To"><input id="f-to" type="date" value={filters.to} onChange={set('to')} /></Field>
        </div>
        <div className="row">
          <button className="btn small" type="submit">Apply filters</button>
          <button className="btn ghost small" type="button" onClick={clear}>Clear</button>
        </div>
      </form>

      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <section className="card">
          <div className="card-title"><h2>{data.length} appointment{data.length === 1 ? '' : 's'}</h2></div>
          {data.length === 0 && <Empty>No appointments match these filters.</Empty>}
          {data.map((a) => (
            <div key={a.id} className="appt-group">
              <AppointmentRow appointment={a} showPatient onChanged={reload} notify={notify} />
              <NotesEditor appointment={a} onSaved={() => { notify('Notes saved'); reload(); }} />
            </div>
          ))}
        </section>
      )}
      </>)}

      {showNew && <NewBookingModal initial={showNew} onClose={closeNew} onBooked={(message) => { closeNew(); notify(message); reload(); setCalendarKey((k) => k + 1); }} />}
      <Toast toast={toast} />
    </main>
  );
}

// Small inline editor for clinic-only notes (never shown to the patient).
function NotesEditor({ appointment, onSaved }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(appointment.staffNotes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/appointments/${appointment.id}/notes`, { staffNotes: text });
      setOpen(false);
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <p className="note-line small">
        {appointment.staffNotes && <span className="muted">Clinic note: {appointment.staffNotes} · </span>}
        <button type="button" className="text-btn" onClick={() => setOpen(true)}>{appointment.staffNotes ? 'Edit note' : '+ Add clinic note'}</button>
      </p>
    );
  }
  return (
    <div className="card flat note-editor">
      <Field id={`note-${appointment.id}`} label={`Clinic note for ${appointment.patientName} (${fmtDate(appointment.date)} ${fmtTime(appointment.startTime)})`} hint="Only visible to staff.">
        <textarea id={`note-${appointment.id}`} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <Alert>{error}</Alert>
      <div className="row">
        <button type="button" className="btn small" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button>
        <button type="button" className="btn secondary small" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}
