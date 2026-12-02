import { fmtDate, fmtTime } from '../lib/format.js';
import { StatusBadge } from './ui.jsx';
import AppointmentActions from './AppointmentActions.jsx';

// One appointment in a list (used on the patient and staff dashboards).
export default function AppointmentRow({ appointment, showPatient = false, onChanged, notify }) {
  return (
    <div className="appt">
      <div className="appt-date">
        <div className="d">{fmtDate(appointment.date, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
        <div>{fmtTime(appointment.startTime)} – {fmtTime(appointment.endTime)}</div>
      </div>
      <div className="appt-main">
        <strong>{appointment.service?.name}</strong>
        {showPatient && <div>{appointment.patient?.name} <span className="muted small">{appointment.patient?.phone}</span></div>}
        {appointment.notes && <div className="muted small">Note: {appointment.notes}</div>}
        {appointment.cancelReason && <div className="muted small">Reason: {appointment.cancelReason}</div>}
      </div>
      <div className="stack" style={{ textAlign: 'right' }}>
        <StatusBadge status={appointment.status} />
        <AppointmentActions appointment={appointment} onChanged={onChanged} notify={notify} />
      </div>
    </div>
  );
}
