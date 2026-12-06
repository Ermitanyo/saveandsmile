import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { STATUS_LABELS, fmtDate, fmtTime, todayManila } from '../../lib/format.js';
import { Alert, Empty, Field, Modal, Spinner, Toast } from '../../components/ui.jsx';
import AppointmentRow from '../../components/AppointmentRow.jsx';
import SlotPicker from '../../components/SlotPicker.jsx';

function NewBookingModal({ preset, onClose, onBooked }) {
  const services = useAsync(async () => (await api.get('/services')).data, []);
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  const [search, setSearch] = useState(preset ? preset.fullName : '');
  const [patients, setPatients] = useState([]);
  const [patient, setPatient] = useState(preset || null);
  const [serviceId, setServiceId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [slot, setSlot] = useState({ date: '', startTime: '' });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (patient) return undefined;
    const t = setTimeout(() => {
      api.get(`/patients${qs({ search })}`).then((res) => setPatients(res.data.slice(0, 8))).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [search, patient]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/appointments', { patientRecordId: patient.id, doctorId: Number(doctorId), source: 'phone', serviceId: Number(serviceId), date: slot.date, startTime: slot.startTime, notes: notes || undefined });
      onBooked();
    } catch (e) {
      setError(e.message);
      if (e.code === 'SLOT_UNAVAILABLE') setSlot({ date: slot.date, startTime: '' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="New booking (phone call)" onClose={onClose} wide>
      <p className="muted small">Patient at the desk right now? Use <strong>Walk-ins</strong> instead. The deposit for phone bookings is paid at the desk.</p>
      <div className="stack">
        {!patient ? (
          <div>
            <Field id="nb-search" label="Find patient" hint="Search by name or phone. New patient? Register them on the Patients page first.">
              <input id="nb-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Field>
            {patients.length === 0 && <p className="muted small">No matching patients.</p>}
            {patients.map((p) => (
              <button key={p.id} type="button" className="btn secondary small" style={{ margin: '0 6px 6px 0' }} onClick={() => setPatient(p)}>
                {p.fullName} {p.phone ? `· ${p.phone}` : ''}
              </button>
            ))}
          </div>
        ) : (
          <div className="row between">
            <div><strong>{patient.fullName}</strong> <span className="muted">{patient.phone}</span></div>
            <button type="button" className="btn secondary small" onClick={() => setPatient(null)}>Change</button>
          </div>
        )}

        {patient && (
          <>
            <Field id="nb-service" label="Service">
              <select id="nb-service" value={serviceId} onChange={(e) => { setServiceId(e.target.value); setSlot({ date: '', startTime: '' }); }}>
                <option value="">Select a service…</option>
                {(services.data || []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.durationMinutes} min)</option>)}
              </select>
            </Field>
            <Field id="nb-doctor" label="Doctor">
              <select id="nb-doctor" value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setSlot({ date: '', startTime: '' }); }}>
                <option value="">Choose a doctor…</option>
                {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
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
    </Modal>
  );
}

export default function Appointments() {
  const location = useLocation();
  const navigate = useNavigate();
  const preset = location.state && location.state.bookFor;
  // The dashboard can open this page already filtered (e.g. "pending" requests to review).
  const [filters, setFilters] = useState({ status: location.state?.status || '', from: todayManila(), to: '', search: '', doctorId: '' });
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  const [applied, setApplied] = useState(filters);
  const [showNew, setShowNew] = useState(Boolean(preset));
  const [toast, notify] = useToast();

  const { data, loading, error, reload } = useAsync(
    async () => (await api.get(`/appointments${qs({ status: applied.status, from: applied.from, to: applied.to, search: applied.search, doctorId: applied.doctorId, order: applied.from ? 'asc' : 'desc' })}`)).data,
    [applied]
  );

  const set = (field) => (e) => setFilters({ ...filters, [field]: e.target.value });
  const apply = (e) => { e.preventDefault(); setApplied(filters); };
  const clear = () => { const f = { status: '', from: '', to: '', search: '', doctorId: '' }; setFilters(f); setApplied(f); };
  const closeNew = () => { setShowNew(false); if (preset) navigate('/staff/appointments', { replace: true, state: null }); };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Appointments</h1><p>Review requests, confirm, reschedule and record outcomes.</p></div>
        <button type="button" className="btn" onClick={() => setShowNew(true)}>+ New booking</button>
      </div>

      <form className="card filter-card" onSubmit={apply}>
        <div className="filter-bar">
          <Field id="f-search" label="Search"><input id="f-search" type="search" placeholder="Name or phone" value={filters.search} onChange={set('search')} /></Field>
          <Field id="f-status" label="Status">
            <select id="f-status" value={filters.status} onChange={set('status')}>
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

      {showNew && <NewBookingModal preset={preset} onClose={closeNew} onBooked={() => { closeNew(); notify('Appointment booked and confirmed'); reload(); }} />}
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
