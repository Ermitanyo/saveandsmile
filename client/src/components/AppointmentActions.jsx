import { useEffect, useState } from 'react';
import { api, qs } from '../services/api.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import { fmtDate, fmtTime, fmtDateTimeFromIso, todayManila } from '../lib/format.js';
import { CALL_OUTCOMES, WAIVER_REASONS } from '../lib/policy.js';
import { Alert, ConfirmDialog, Field, Modal } from './ui.jsx';
import SlotPicker from './SlotPicker.jsx';

const ACTIVE = ['pending', 'confirmed', 'rescheduled'];

// The doctor's next free start time today (for a patient who arrives after the grace period).
function NextFreeTime({ appointment }) {
  const [text, setText] = useState('Checking…');
  useEffect(() => {
    const now = new Date();
    api.get(`/availability/slots${qs({ serviceId: appointment.serviceId, date: todayManila(), doctorId: appointment.doctorId, excludeAppointmentId: appointment.id })}`)
      .then((res) => {
        const next = res.data.slots.find((s) => new Date(s.startAt) >= now);
        setText(next ? fmtTime(next.startTime) : 'no free time left today');
      })
      .catch(() => setText('could not check'));
  }, [appointment.id, appointment.serviceId, appointment.doctorId]);
  return (
    <Alert type="warn">
      The patient is past the grace period. {appointment.doctorName}&apos;s next free time today: <strong>{text}</strong>.
      You may still check them in if the doctor agrees to see them now.
    </Alert>
  );
}

// Front desk call log: the patient's number, earlier calls, and a form to log this call.
function CallLog({ appointment, onClose, onSaved }) {
  const [calls, setCalls] = useState(null);
  const [form, setForm] = useState({ outcome: '', etaMinutes: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const p = appointment.patient || {};
  const phones = [p.phone && { label: appointment.patientName, number: p.phone }, p.guardianPhone && { label: `${p.guardianName || 'Guardian'} (guardian)`, number: p.guardianPhone }].filter(Boolean);

  const load = () => api.get(`/appointments/${appointment.id}/contacts`).then((res) => setCalls(res.data)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [appointment.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/appointments/${appointment.id}/contacts`, {
        outcome: form.outcome, note: form.note || undefined,
        etaMinutes: form.outcome === 'coming_late' ? Number(form.etaMinutes) : undefined,
      });
      setForm({ outcome: '', etaMinutes: '', note: '' });
      await load();
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Call the patient" onClose={onClose}>
      <p className="muted">{appointment.service?.name} · {fmtDate(appointment.date)} at {fmtTime(appointment.startTime)}</p>
      {phones.length === 0 && <Alert type="warn">No phone number on file.</Alert>}
      {phones.map((ph) => <p key={ph.number}><strong>{ph.label}:</strong> <a href={`tel:${ph.number}`}>{ph.number}</a></p>)}
      <h3 className="h-small">Calls so far</h3>
      {calls && calls.length === 0 && <p className="muted small">No calls logged yet.</p>}
      {calls && calls.length > 0 && (
        <ul className="call-list">
          {calls.map((c) => (
            <li key={c.id}>
              <strong>{CALL_OUTCOMES[c.outcome]}</strong>{c.etaMinutes ? ` (about ${c.etaMinutes} min)` : ''}{c.note ? ` · ${c.note}` : ''}
              <div className="muted small">{fmtDateTimeFromIso(c.createdAt)} · {c.staffName}</div>
            </li>
          ))}
        </ul>
      )}
      <h3 className="h-small">Log this call</h3>
      <div className="form-grid">
        <Field id={`co-${appointment.id}`} label="Result">
          <select id={`co-${appointment.id}`} value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })}>
            <option value="">Choose…</option>
            {Object.entries(CALL_OUTCOMES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        {form.outcome === 'coming_late' && (
          <Field id={`ce-${appointment.id}`} label="Arriving in (minutes)">
            <input id={`ce-${appointment.id}`} type="number" min="1" max="240" value={form.etaMinutes} onChange={(e) => setForm({ ...form, etaMinutes: e.target.value })} />
          </Field>
        )}
      </div>
      <Field id={`cn-${appointment.id}`} label="Note (optional)">
        <input id={`cn-${appointment.id}`} type="text" maxLength={255} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      </Field>
      <Alert>{error}</Alert>
      <div className="modal-actions">
        <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className="btn" onClick={save} disabled={busy || !form.outcome || (form.outcome === 'coming_late' && !form.etaMinutes)}>
          {busy ? 'Saving…' : 'Log call'}
        </button>
      </div>
    </Modal>
  );
}

// Buttons for one appointment. The server tells us which actions are allowed (allowedStatuses,
// canReschedule, canExcuseNoShow), so these rules live in one place: the backend.
export default function AppointmentActions({ appointment, onChanged, notify }) {
  const { user } = useAuth();
  const isStaff = user.role !== 'patient';
  const [dialog, setDialog] = useState(null); // { status } | 'reschedule' | 'calls' | 'excuse'
  const [reason, setReason] = useState('');
  const [cancelType, setCancelType] = useState('');
  const [category, setCategory] = useState('');
  const [guardianPresent, setGuardianPresent] = useState(false);
  const [guardianVerified, setGuardianVerified] = useState(false);
  const [identityChecked, setIdentityChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slot, setSlot] = useState({ date: '', startTime: '' });

  const allowed = appointment.allowedStatuses || [];
  const close = () => {
    setDialog(null); setReason(''); setCancelType(''); setCategory(''); setGuardianPresent(false); setGuardianVerified(false); setIdentityChecked(false); setError(''); setSlot({ date: '', startTime: '' });
  };

  const run = async (fn, message) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      notify?.(message);
      close();
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = (status) => run(() => api.patch(`/appointments/${appointment.id}/status`, {
    status,
    reason: reason || undefined,
    cancelType: status === 'cancelled' && appointment.status !== 'pending' ? cancelType : undefined,
    guardianPresent: status === 'arrived' && guardianPresent ? true : undefined,
    guardianVerified: status === 'arrived' && guardianVerified ? true : undefined,
    identityChecked: status === 'arrived' && identityChecked ? true : undefined,
  }), status === 'arrived' && guardianVerified ? 'Checked in, and the guardian is now verified' : 'Appointment updated');

  const reschedule = () => run(
    () => api.patch(`/appointments/${appointment.id}/reschedule`, { date: slot.date, startTime: slot.startTime }),
    isStaff ? 'Appointment rescheduled' : 'Appointment moved. Your deposit moves with it.',
  );

  const excuse = () => run(
    () => api.post(`/appointments/${appointment.id}/waive-strike`, { reasonCategory: category, note: reason || undefined }),
    'No-show excused',
  );

  const labelFor = (status) => {
    if (status === 'cancelled') return appointment.status === 'pending' ? 'Decline' : 'Cancel';
    if (status === 'confirmed' && appointment.status === 'no_show') return 'Undo no-show';
    if (status === 'confirmed' && appointment.source === 'walk_in') return 'Accept walk-in';
    return {
      confirmed: 'Confirm', arrived: 'Check in', in_progress: 'Start treatment', completed: 'Complete', no_show: 'No-show',
    }[status] || status;
  };
  // The one "next step" is the solid button; cancelling is a quiet red outline; the rest are neutral.
  const PRIMARY = ['confirmed', 'arrived', 'in_progress', 'completed'];
  const classFor = (status) => (PRIMARY.includes(status) ? '' : status === 'cancelled' ? 'danger-soft' : 'secondary');

  const dialogText = {
    cancelled: appointment.status === 'pending'
      ? 'The patient will be told the request was not accepted.'
      : 'The patient will be notified. This cannot be undone.',
    completed: 'Mark this appointment as completed?',
    no_show: 'Mark this patient as a no-show? The deposit is kept and it counts as a missed visit.',
    arrived: 'Check this patient in as arrived?',
    in_progress: 'Start the treatment now?',
    confirmed: appointment.status === 'no_show' ? 'Put this visit back as confirmed (the no-show is removed)?' : 'Confirm this appointment?',
  };

  const canCall = isStaff && ACTIVE.includes(appointment.status);
  const patientNote = !isStaff && !appointment.canReschedule && ['confirmed', 'rescheduled'].includes(appointment.status) && appointment.rescheduleNote;
  if (allowed.length === 0 && !appointment.canReschedule && !canCall && !appointment.canExcuseNoShow && !patientNote) return null;
  const summary = `${appointment.service?.name} on ${fmtDate(appointment.date)} at ${fmtTime(appointment.startTime)}`;
  const confirmBlocked = dialog && dialog.status && (
    (dialog.status === 'cancelled' && (!reason.trim() || (appointment.status !== 'pending' && !cancelType)))
    || (dialog.status === 'no_show' && !appointment.callCount)
    || (dialog.status === 'arrived' && appointment.needsGuardianVerification && !guardianVerified)
  );
  const movesLeft = 2 - (appointment.patientRescheduleCount || 0);

  return (
    <>
      <div className="actions">
        {allowed.map((status) => (
          <button
            key={status} type="button" className={`btn small ${classFor(status)}`}
            onClick={() => (status === 'confirmed' && appointment.status === 'pending' ? changeStatus('confirmed') : setDialog({ status }))}
            disabled={busy}
          >
            {labelFor(status)}
          </button>
        ))}
        {appointment.canReschedule && (
          <button type="button" className="btn small secondary" onClick={() => setDialog('reschedule')}>Reschedule</button>
        )}
        {canCall && <button type="button" className="btn small ghost" onClick={() => setDialog('calls')}>Log a call{appointment.callCount ? ` (${appointment.callCount})` : ''}</button>}
        {appointment.canExcuseNoShow && <button type="button" className="btn small ghost" onClick={() => setDialog('excuse')}>Excuse no-show</button>}
      </div>
      {patientNote && <p className="muted small" style={{ maxWidth: 260 }}>{appointment.rescheduleNote}</p>}

      {dialog && dialog.status && (
        <ConfirmDialog
          title={`${labelFor(dialog.status)}?`}
          message={`${summary}. ${dialogText[dialog.status]}`}
          confirmLabel={`Yes, ${labelFor(dialog.status).toLowerCase()}`}
          danger={dialog.status === 'cancelled'}
          busy={busy}
          disabled={confirmBlocked}
          onCancel={close}
          onConfirm={() => changeStatus(dialog.status)}
        >
          {dialog.status === 'arrived' && appointment.timing === 'overdue' && <NextFreeTime appointment={appointment} />}
          {dialog.status === 'arrived' && appointment.needsGuardian && (
            <label className="check">
              <input type="checkbox" checked={guardianPresent} onChange={(e) => setGuardianPresent(e.target.checked)} />
              {appointment.patientName} is a minor: a parent or guardian is here with them
              {appointment.patient?.guardianName ? ` (${appointment.patient.guardianName})` : ''}.
            </label>
          )}
          {dialog.status === 'arrived' && appointment.needsGuardianVerification && appointment.patientIsMinor !== false && (
            <div className="verify-box">
              <strong>First visit with this guardian: verify them</strong>
              <p className="small">This child was booked online by their {appointment.bookingGuardianRelationship}, who the clinic has not verified yet. Ask for:</p>
              <ul className="small">
                <li>the guardian&apos;s valid ID, and</li>
                <li>the child&apos;s birth certificate{appointment.needsAuthorizationLetter ? ', plus a signed authorization letter from a parent (they are not the parent)' : ''}.</li>
              </ul>
              <label className="check">
                <input type="checkbox" checked={guardianVerified} onChange={(e) => setGuardianVerified(e.target.checked)} />
                I checked the documents: they may book and bring this child.
              </label>
              <p className="muted small">No documents? Do not check the child in. The parent can come back with them.</p>
            </div>
          )}
          {dialog.status === 'arrived' && appointment.needsGuardianVerification && appointment.patientIsMinor === false && (
            <div className="verify-box">
              <strong>First visit with this relative: verify them</strong>
              <p className="small">{appointment.patientName} was booked online by their {appointment.bookingGuardianRelationship}, who the clinic has not verified yet. Check:</p>
              <ul className="small">
                <li>the relative&apos;s valid ID, and</li>
                <li>that {appointment.patientName} agrees this person may book for them (ask them directly), or an authorization letter or guardianship papers if they cannot answer.</li>
              </ul>
              <label className="check">
                <input type="checkbox" checked={guardianVerified} onChange={(e) => setGuardianVerified(e.target.checked)} />
                I checked: this relative may book for {appointment.patientName}.
              </label>
              <p className="muted small">If the patient does not agree, do not tick this: open the patient&apos;s record, turn off this relative&apos;s link, then check the patient in.</p>
            </div>
          )}
          {dialog.status === 'arrived' && isStaff && appointment.patientIdentityVerified === false && !(appointment.needsGuardianVerification && appointment.patientIsMinor) && (
            <div className="verify-box">
              <strong>Patient record pending verification</strong>
              <p className="small">This record was made online and the clinic has not seen {appointment.patientName}&apos;s ID yet.</p>
              <label className="check">
                <input type="checkbox" checked={identityChecked} onChange={(e) => setIdentityChecked(e.target.checked)} />
                I checked {appointment.patientName}&apos;s valid ID{appointment.patientIsMinor ? ' (or birth certificate)' : ''}: the name and birth date match.
              </label>
              <p className="muted small">No ID today? You can still check them in. The record stays pending until next time.</p>
            </div>
          )}
          {dialog.status === 'no_show' && !appointment.callCount && (
            <Alert type="warn">Call the patient first and log the call (even if nobody answers). Then you can record the no-show.</Alert>
          )}
          {dialog.status === 'cancelled' && appointment.status !== 'pending' && (
            <fieldset className="stack" style={{ border: 0, padding: 0 }}>
              <legend className="h-small">Why is it cancelled?</legend>
              <label className="check">
                <input type="radio" name={`ct-${appointment.id}`} checked={cancelType === 'patient_request'} onChange={() => setCancelType('patient_request')} />
                The patient asked (the deposit is kept)
              </label>
              <label className="check">
                <input type="radio" name={`ct-${appointment.id}`} checked={cancelType === 'clinic'} onChange={() => setCancelType('clinic')} />
                The clinic cannot proceed: doctor unavailable, closure, typhoon… (the deposit is refunded)
              </label>
            </fieldset>
          )}
          {dialog.status === 'cancelled' && (
            <Field id={`reason-${appointment.id}`} label="Reason">
              <input id={`reason-${appointment.id}`} type="text" maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
          <Alert>{error}</Alert>
        </ConfirmDialog>
      )}

      {dialog === 'reschedule' && (
        <Modal title="Reschedule appointment" onClose={close} wide>
          <p className="muted">{appointment.patientName} – {summary} with {appointment.doctorName}</p>
          {!isStaff && (
            <Alert type="info">
              Moving is free and your deposit moves with the appointment. You stay with {appointment.doctorName}.
              {' '}You can move it {movesLeft} more {movesLeft === 1 ? 'time' : 'times'}.
            </Alert>
          )}
          <SlotPicker serviceId={appointment.serviceId} doctorId={appointment.doctorId} value={slot} onChange={setSlot} excludeAppointmentId={isStaff ? appointment.id : undefined} />
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Go back</button>
            <button type="button" className="btn" onClick={reschedule} disabled={busy || !slot.date || !slot.startTime}>
              {busy ? 'Saving…' : 'Move appointment'}
            </button>
          </div>
        </Modal>
      )}

      {dialog === 'calls' && <CallLog appointment={appointment} onClose={() => { close(); onChanged(); }} onSaved={() => {}} />}

      {dialog === 'excuse' && (
        <Modal title="Excuse this no-show?" onClose={close}>
          <p className="muted">{summary}. It will no longer count as a missed visit for {appointment.patientName}.</p>
          <Field id={`ex-${appointment.id}`} label="Reason">
            <select id={`ex-${appointment.id}`} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Choose a reason…</option>
              {Object.entries(WAIVER_REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </Field>
          <Field id={`exn-${appointment.id}`} label={category === 'other' ? 'Note (required)' : 'Note (optional)'}>
            <input id={`exn-${appointment.id}`} type="text" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Go back</button>
            <button type="button" className="btn" onClick={excuse} disabled={busy || !category || (category === 'other' && !reason.trim())}>
              {busy ? 'Saving…' : 'Excuse no-show'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
