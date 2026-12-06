import { useState } from 'react';
import { api } from '../../services/api.js';
import { fmtDate, fmtTime } from '../../lib/format.js';
import { dayOfWeek, halfDays, LEAVE_TYPE_LABELS } from '../../lib/calendar.js';
import { Alert, Field, Modal } from '../ui.jsx';

// "Request time off" form. A doctor files for themselves (the lead doctor approves it).
// The lead doctor can also file for another doctor (doctors = list to choose from); that is
// approved at once, e.g. when a doctor calls in sick.
// doctorId (optional): preselects the doctor when the lead doctor clicked in that doctor's column.
export default function LeaveRequestModal({ date, doctorId, clinicDays, doctors, isLead, onClose, onSaved }) {
  const [form, setForm] = useState({
    doctorId: doctorId && doctors && doctors.some((d) => d.id === doctorId) ? String(doctorId) : '', leaveType: 'personal', part: 'whole', startDate: date, endDate: date, startTime: '', endTime: '', reason: '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [affected, setAffected] = useState(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const clinicDay = (clinicDays || []).find((d) => d.dayOfWeek === dayOfWeek(form.startDate));
  const halves = halfDays(clinicDay);
  const times = form.part === 'morning' && halves ? halves.morning
    : form.part === 'afternoon' && halves ? halves.afternoon
      : { start: form.startTime, end: form.endTime };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErrors({}); setMessage('');
    try {
      const whole = form.part === 'whole';
      const res = await api.post('/leave', {
        doctorId: doctors && form.doctorId ? Number(form.doctorId) : undefined,
        leaveType: form.leaveType, reason: form.reason || undefined,
        startDate: form.startDate, endDate: whole ? form.endDate : form.startDate, allDay: whole,
        startTime: whole ? undefined : times.start, endTime: whole ? undefined : times.end,
      });
      if (res.data.affected && res.data.affected.length) {
        setAffected({ message: res.message, list: res.data.affected });
      } else {
        onSaved(res.message);
      }
    } catch (err) {
      setErrors(err.errors || {}); setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (affected) {
    return (
      <Modal title="Leave saved" onClose={() => onSaved(affected.message)}>
        <Alert type="warn">These appointments fall inside this time. {isLead ? 'Once approved, ask the front desk to move them.' : 'If it is approved, the front desk will move them.'}</Alert>
        <ul>{affected.list.map((a) => <li key={a.id}>{fmtDate(a.date)} {fmtTime(a.startTime)} · {a.patientName} · {a.service}</li>)}</ul>
        <div className="modal-actions"><button type="button" className="btn" onClick={() => onSaved(affected.message)}>OK</button></div>
      </Modal>
    );
  }

  return (
    <Modal title={doctors ? 'Add leave for a doctor' : 'Request time off'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="stack">
        {!isLead && <p className="muted small">The lead doctor approves your request. Until then patients can still book you.</p>}
        {doctors && (
          <Field id="lv-doctor" label="Doctor">
            <select id="lv-doctor" value={form.doctorId} onChange={(e) => set({ doctorId: e.target.value })}>
              <option value="">Me</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
        )}
        <Field id="lv-type" label="Type of leave">
          <select id="lv-type" value={form.leaveType} onChange={(e) => set({ leaveType: e.target.value })}>
            {Object.entries(LEAVE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label">How long?</legend>
          {[
            ['whole', 'Whole day(s)'],
            ['morning', halves ? `Morning off (${fmtTime(halves.morning.start)} – ${fmtTime(halves.morning.end)})` : 'Morning off'],
            ['afternoon', halves ? `Afternoon off (${fmtTime(halves.afternoon.start)} – ${fmtTime(halves.afternoon.end)})` : 'Afternoon off'],
            ['hours', 'Specific hours'],
          ].map(([v, label]) => (
            <label key={v} className="check"><input type="radio" name="lv-part" checked={form.part === v} onChange={() => set({ part: v })} disabled={v !== 'whole' && v !== 'hours' && !halves} /> {label}</label>
          ))}
        </fieldset>
        <div className="form-grid">
          <Field id="lv-start" label={form.part === 'whole' ? 'From' : 'Date'} error={errors.startDate}>
            <input id="lv-start" type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value, endDate: e.target.value > form.endDate ? e.target.value : form.endDate })} />
          </Field>
          {form.part === 'whole' && (
            <Field id="lv-end" label="Until (last day off)" error={errors.endDate}>
              <input id="lv-end" type="date" min={form.startDate} value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} />
            </Field>
          )}
          {form.part === 'hours' && (
            <>
              <Field id="lv-from" label="From" error={errors.startTime}><input id="lv-from" type="time" step="1800" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} /></Field>
              <Field id="lv-to" label="To" error={errors.endTime}><input id="lv-to" type="time" step="1800" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} /></Field>
            </>
          )}
        </div>
        <Field id="lv-reason" label="Reason (only you and the lead doctor see it)">
          <input id="lv-reason" type="text" maxLength={255} value={form.reason} onChange={(e) => set({ reason: e.target.value })} />
        </Field>
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy || (form.part === 'hours' && (!form.startTime || !form.endTime))}>
            {busy ? 'Sending…' : isLead ? 'Save leave' : 'Send request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
