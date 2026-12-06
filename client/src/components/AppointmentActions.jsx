import { useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import { fmtDate, fmtTime } from '../lib/format.js';
import { Alert, ConfirmDialog, Field, Modal } from './ui.jsx';
import SlotPicker from './SlotPicker.jsx';

// Buttons for one appointment. The server tells us which actions are allowed (allowedStatuses,
// canReschedule), so these rules live in one place: the backend.
export default function AppointmentActions({ appointment, onChanged, notify }) {
  const { user } = useAuth();
  const isStaff = user.role !== 'patient';
  const [dialog, setDialog] = useState(null); // { status } | 'reschedule'
  const [reason, setReason] = useState('');
  const [guardianPresent, setGuardianPresent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slot, setSlot] = useState({ date: '', startTime: '' });

  const allowed = appointment.allowedStatuses || [];
  const close = () => { setDialog(null); setReason(''); setGuardianPresent(false); setError(''); setSlot({ date: '', startTime: '' }); };

  const changeStatus = async (status, why) => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/appointments/${appointment.id}/status`, {
        status, reason: why || undefined, guardianPresent: status === 'arrived' && guardianPresent ? true : undefined,
      });
      notify?.('Appointment updated');
      close();
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const reschedule = async () => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/appointments/${appointment.id}/reschedule`, { date: slot.date, startTime: slot.startTime });
      notify?.('Appointment rescheduled');
      close();
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const labelFor = (status) => {
    if (status === 'cancelled') return isStaff && appointment.status === 'pending' ? 'Decline' : 'Cancel';
    return {
      confirmed: 'Confirm', arrived: 'Check in', in_progress: 'Start treatment', completed: 'Complete', no_show: 'No-show',
    }[status] || status;
  };
  // The one "next step" is the solid button; cancelling is a quiet red outline; the rest are neutral.
  const PRIMARY = ['confirmed', 'arrived', 'in_progress', 'completed'];
  const classFor = (status) => (PRIMARY.includes(status) ? '' : status === 'cancelled' ? 'danger-soft' : 'secondary');

  const dialogText = {
    cancelled: isStaff ? 'The patient will be notified. This cannot be undone.' : 'Are you sure you want to cancel this appointment? This cannot be undone.',
    completed: 'Mark this appointment as completed?',
    no_show: 'Mark this patient as a no-show?',
    arrived: 'Check this patient in as arrived?',
    in_progress: 'Start the treatment now?',
  };

  if (allowed.length === 0 && !appointment.canReschedule) return null;
  const summary = `${appointment.service?.name} on ${fmtDate(appointment.date)} at ${fmtTime(appointment.startTime)}`;

  return (
    <>
      <div className="actions">
        {allowed.map((status) => (
          <button
            key={status} type="button" className={`btn small ${classFor(status)}`}
            onClick={() => (status === 'confirmed' ? changeStatus('confirmed') : setDialog({ status }))}
            disabled={busy}
          >
            {labelFor(status)}
          </button>
        ))}
        {appointment.canReschedule && (
          <button type="button" className="btn small secondary" onClick={() => setDialog('reschedule')}>Reschedule</button>
        )}
      </div>

      {dialog && dialog.status && (
        <ConfirmDialog
          title={`${labelFor(dialog.status)} appointment?`}
          message={`${summary}. ${dialogText[dialog.status]}`}
          confirmLabel={`Yes, ${labelFor(dialog.status).toLowerCase()}`}
          danger={dialog.status === 'cancelled'}
          busy={busy}
          onCancel={close}
          onConfirm={() => changeStatus(dialog.status, reason)}
        >
          {dialog.status === 'arrived' && appointment.needsGuardian && (
            <label className="check">
              <input type="checkbox" checked={guardianPresent} onChange={(e) => setGuardianPresent(e.target.checked)} />
              {appointment.patientName} is a minor: a parent or guardian is here with them
              {appointment.patient?.guardianName ? ` (${appointment.patient.guardianName})` : ''}.
            </label>
          )}
          {dialog.status === 'cancelled' && (
            <Field id={`reason-${appointment.id}`} label="Reason (optional)">
              <input id={`reason-${appointment.id}`} type="text" maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
          <Alert>{error}</Alert>
        </ConfirmDialog>
      )}

      {dialog === 'reschedule' && (
        <Modal title="Reschedule appointment" onClose={close} wide>
          <p className="muted">{appointment.patientName} – {summary} with {appointment.doctorName}</p>
          <SlotPicker serviceId={appointment.serviceId} doctorId={appointment.doctorId} value={slot} onChange={setSlot} excludeAppointmentId={appointment.id} />
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Go back</button>
            <button type="button" className="btn" onClick={reschedule} disabled={busy || !slot.date || !slot.startTime}>
              {busy ? 'Saving…' : 'Move appointment'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
