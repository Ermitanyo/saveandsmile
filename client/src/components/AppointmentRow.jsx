import { fmtDate, fmtTime } from '../lib/format.js';
import { StatusBadge } from './ui.jsx';
import AppointmentActions from './AppointmentActions.jsx';
import FeeActions, { FeeChip } from './FeeActions.jsx';
import CheckinQr from './CheckinQr.jsx';

// Calendar-style date: "DEC / 6 / Sun".
export const DateTile = ({ date }) => (
  <div className="date-tile" aria-hidden="true">
    <span className="mon">{fmtDate(date, { month: 'short' })}</span>
    <span className="day">{Number(date.slice(8, 10))}</span>
    <span className="dow">{fmtDate(date, { weekday: 'short' })}</span>
  </div>
);

// One appointment in a list (used on the patient and staff dashboards).
export default function AppointmentRow({ appointment: a, showPatient = false, onChanged, notify }) {
  const contact = a.patient?.phone || a.patient?.guardianPhone;
  return (
    <div className="appt">
      <DateTile date={a.date} />
      <div className="appt-main">
        <div className="appt-title">{a.service?.name}</div>
        <div className="appt-meta">
          <span className="sr-only">{fmtDate(a.date)}, </span>
          {fmtTime(a.startTime)} – {fmtTime(a.endTime)} · {a.doctorName}
        </div>
        <div className="appt-meta">
          {a.patientName}{showPatient && contact && ` · ${contact}`}
        </div>
        {a.notes && <div className="appt-meta">“{a.notes}”</div>}
        {a.cancelReason && <div className="appt-meta">Reason: {a.cancelReason}</div>}
        <div style={{ marginTop: 4 }}><FeeChip appointment={a} /></div>
      </div>
      <div className="appt-side">
        <StatusBadge status={a.status} />
        <CheckinQr appointment={a} />
        <AppointmentActions appointment={a} onChanged={onChanged} notify={notify} />
        <FeeActions appointment={a} onChanged={onChanged} notify={notify} />
      </div>
    </div>
  );
}
