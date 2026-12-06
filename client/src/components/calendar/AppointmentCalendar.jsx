import { useEffect, useMemo, useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { STATUS_LABELS, fmtDate, fmtMonth, fmtTime, todayManila } from '../../lib/format.js';
import {
  addDays, dayOfWeek, doctorColor, fromMin, leavesOn, monthGrid, toMin, weekDays, LEAVE_TYPE_LABELS,
} from '../../lib/calendar.js';
import { Alert, Modal, Spinner } from '../ui.jsx';
import MonthGrid from './MonthGrid.jsx';
import AppointmentRow from '../AppointmentRow.jsx';

const PX_PER_MIN = 1.8; // 30 minutes = 54 px: room for the service and the patient
// Unpaid bookings that ran out of time: hidden unless "Show expired" is ticked.
// Everything else (confirmed, arrived, completed, cancelled, no-show...) is shown, coloured by status.
const HIDDEN = ['expired'];

// Where the appointments sit inside one column: overlapping ones share the width side by side.
function layout(items) {
  const sorted = [...items].sort((a, b) => toMin(a.startTime) - toMin(b.startTime));
  const lanes = [];
  const placed = sorted.map((a) => {
    let lane = lanes.findIndex((end) => end <= toMin(a.startTime));
    if (lane === -1) { lane = lanes.length; lanes.push(0); }
    lanes[lane] = toMin(a.endTime);
    return { a, lane };
  });
  return placed.map((p) => ({ ...p, lanes: lanes.length }));
}

function rangeFor(view, cursor) {
  if (view === 'day') return [cursor, cursor];
  if (view === 'week') { const w = weekDays(cursor); return [w[0], w[6]]; }
  const g = monthGrid(cursor.slice(0, 7));
  return [g[0], g[41]];
}

// Google-Calendar-style board: Day (one column per doctor), Week and Month views.
// Doctors' leave and regular days off are shaded so everyone sees who is available.
// Used on Appointments (front desk), My schedule (one doctor) and Doctor schedules (lead doctor).
//   lockDoctor     only one doctor is shown (hides the doctor menu)
//   leaveStatus    which leave to shade: 'approved', or 'approved,pending' to also show requests
//   onEmptyClick   called with (date, doctorId) when an empty part of a day is clicked, in every view
//                  (book, request time off...). Only today and future days are clickable.
//   actionLabel / onAction   the main button, shown left of Day / Week / Month (e.g. "+ New booking")
//   renderMonthDay / monthDayClass   custom month cells
//   refreshKey     change it to reload appointments and leave
export default function AppointmentCalendar({
  doctors, notify, actionLabel, onAction, lockDoctor = false, leaveStatus = 'approved', onEmptyClick,
  renderMonthDay, monthDayClass, refreshKey = 0, initialView = 'week', hint,
}) {
  const [view, setView] = useState(initialView);
  const [cursor, setCursor] = useState(todayManila());
  const [doctorId, setDoctorId] = useState(lockDoctor && doctors && doctors[0] ? String(doctors[0].id) : '');
  const [showCancelled, setShowCancelled] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [from, to] = rangeFor(view, cursor);

  const clinic = useAsync(async () => (await api.get('/schedules')).data, []);
  const duty = useAsync(async () => (await api.get('/doctors/duty')).data, [refreshKey]);
  const appts = useAsync(
    async () => (await api.get(`/appointments${qs({ from, to, doctorId, order: 'asc' })}`)).data,
    [from, to, doctorId, refreshKey],
  );
  const leave = useAsync(async () => (await api.get(`/leave${qs({ from, to, status: leaveStatus })}`)).data, [from, to, leaveStatus, refreshKey]);

  // Refresh every minute so the board stays current at the front desk.
  useEffect(() => {
    const t = setInterval(() => appts.reload(), 60000);
    return () => clearInterval(t);
  }, [appts.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = (appts.data || []).filter((a) => showCancelled || !HIDDEN.includes(a.status));
  const shownDoctors = (doctors || []).filter((d) => !doctorId || String(d.id) === String(doctorId));
  const open = list.find((a) => a.id === openId) || (appts.data || []).find((a) => a.id === openId);

  // Time axis: earliest opening to latest closing of the week (fallback 8:00–20:00).
  const [dayStart, dayEnd] = useMemo(() => {
    const days = (clinic.data || []).filter((d) => d.isOpen);
    if (!days.length) return [8 * 60, 20 * 60];
    return [Math.min(...days.map((d) => toMin(d.openTime))), Math.max(...days.map((d) => toMin(d.closeTime)))];
  }, [clinic.data]);
  const hours = [];
  for (let m = Math.floor(dayStart / 60) * 60; m < dayEnd; m += 60) hours.push(m);
  const height = (dayEnd - dayStart) * PX_PER_MIN;

  const clinicDay = (date) => (clinic.data || []).find((d) => d.dayOfWeek === dayOfWeek(date));
  const onDuty = (dId, date) => {
    const row = (duty.data || []).find((d) => d.id === dId);
    return !row || row.days[dayOfWeek(date)];
  };

  const step = (n) => {
    if (view === 'day') setCursor(addDays(cursor, n));
    else if (view === 'week') setCursor(addDays(cursor, 7 * n));
    else {
      const [y, m] = cursor.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + n, 1));
      setCursor(d.toISOString().slice(0, 10));
    }
  };
  const title = view === 'day' ? fmtDate(cursor, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : view === 'week' ? `${fmtDate(from, { month: 'short', day: 'numeric' })} – ${fmtDate(to, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : fmtMonth(cursor.slice(0, 7));

  const event = (a, style) => (
    <button key={a.id} type="button" className={`cal-event st-${a.status}`} style={{ ...style, borderLeftColor: doctorColor(doctors, a.doctorId) }}
      onClick={(e) => { e.stopPropagation(); setOpenId(a.id); }} title={`${fmtTime(a.startTime)} ${a.patientName} · ${a.service?.name} · ${a.doctorName} · ${STATUS_LABELS[a.status]}`}>
      {/* Service first (up to 2 lines), then time and patient, then status and doctor if there is room. */}
      <span className="ev-service">{a.isEmergency ? '⚠ ' : ''}{a.service?.name}</span>
      <span className="ev-name"><span className="ev-time">{fmtTime(a.startTime)}</span> · {a.patientName}</span>
      <span className="ev-meta">
        {a.status !== 'confirmed' ? STATUS_LABELS[a.status] : ''}
        {a.status !== 'confirmed' && view !== 'day' ? ' · ' : ''}
        {view !== 'day' ? a.doctorName : ''}
      </span>
    </button>
  );

  // One time-grid column (a doctor on a day, or a day for all chosen doctors).
  const column = (key, date, items, shades, colDoctorId) => (
    <div key={key} className={`tg-col${onEmptyClick && date >= todayManila() ? ' clickable' : ''}`} style={{ height }}
      onClick={onEmptyClick && date >= todayManila() ? () => onEmptyClick(date, colDoctorId) : undefined}>
      {hours.map((m) => <div key={m} className="tg-line" style={{ top: (m - dayStart) * PX_PER_MIN }} />)}
      {shades.map((s, i) => (
        <div key={i} className={`tg-shade${s.pending ? ' pending' : ''}`} style={{ top: (s.start - dayStart) * PX_PER_MIN, height: (s.end - s.start) * PX_PER_MIN }}>
          <span>{s.label}</span>
        </div>
      ))}
      {layout(items).map(({ a, lane, lanes }) => event(a, {
        position: 'absolute',
        top: (toMin(a.startTime) - dayStart) * PX_PER_MIN,
        height: Math.max((toMin(a.endTime) - toMin(a.startTime)) * PX_PER_MIN - 2, 18),
        left: `calc(${(100 / lanes) * lane}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
      }))}
      {key.includes(todayManila()) && <NowLine dayStart={dayStart} dayEnd={dayEnd} />}
    </div>
  );

  // Shaded blocks: clinic closed / break, a doctor's day off, approved leave.
  const shadesFor = (date, dId) => {
    const out = [];
    const cd = clinicDay(date);
    if (!cd || !cd.isOpen) return [{ start: dayStart, end: dayEnd, label: 'Clinic closed' }];
    if (toMin(cd.openTime) > dayStart) out.push({ start: dayStart, end: toMin(cd.openTime), label: '' });
    if (toMin(cd.closeTime) < dayEnd) out.push({ start: toMin(cd.closeTime), end: dayEnd, label: '' });
    if (cd.breakStart && cd.breakEnd) out.push({ start: toMin(cd.breakStart), end: toMin(cd.breakEnd), label: 'Break' });
    if (dId != null) {
      if (!onDuty(dId, date)) return [{ start: dayStart, end: dayEnd, label: 'Regular day off' }];
      leavesOn(leave.data, dId, date).forEach((l) => {
        const pending = l.status === 'pending';
        const label = `${LEAVE_TYPE_LABELS[l.leaveType] || 'On leave'}${pending ? ' (waiting for approval)' : ''}`;
        out.push(l.allDay
          ? { start: dayStart, end: dayEnd, label, pending }
          : { start: toMin(l.startTime), end: toMin(l.endTime), label, pending });
      });
    }
    return out;
  };

  return (
    <section className="card cal-card">
      <div className="cal-toolbar">
        <div className="row">
          <button type="button" className="btn secondary small" onClick={() => setCursor(todayManila())}>Today</button>
          <button type="button" className="btn ghost small" onClick={() => step(-1)} aria-label="Previous">‹</button>
          <button type="button" className="btn ghost small" onClick={() => step(1)} aria-label="Next">›</button>
          <h2 className="cal-title">{title}</h2>
        </div>
        <div className="row">
          {!lockDoctor && (
            <>
              <label className="sr-only" htmlFor="cal-doctor">Doctor</label>
              <select id="cal-doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
                <option value="">All doctors</option>
                {(doctors || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </>
          )}
          <label className="check small"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Show expired (unpaid)</label>
          {onAction && <button type="button" className="btn small" onClick={onAction}>{actionLabel}</button>}
          <div className="seg" role="group" aria-label="View">
            {['day', 'week', 'month'].map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="cal-legend">
        {!lockDoctor && (doctors || []).map((d) => <span key={d.id}><i style={{ background: doctorColor(doctors, d.id) }} />{d.name}</span>)}
        <span><i className="lg-pending" />Pending</span>
        <span><i className="lg-st arrived" />Arrived / with doctor</span>
        <span><i className="lg-st completed" />Completed</span>
        <span><i className="lg-st no_show" />No-show</span>
        <span><i className="lg-st cancelled" />Cancelled</span><span><i className="lg-shade" />Not available</span>
        {leaveStatus.includes('pending') && <span><i className="lg-shade pending" />Leave waiting for approval</span>}
      </div>
      {hint && <p className="muted small" style={{ margin: '0 0 8px' }}>{hint}</p>}

      <Alert>{appts.error && appts.error.message}</Alert>
      {(appts.loading && !appts.data) && <Spinner />}

      {view === 'month' && (
        <MonthGrid
          month={cursor.slice(0, 7)}
          onDayClick={(d) => { setCursor(d); setView('day'); }}
          onCellClick={onEmptyClick ? (d, check) => (check ? d >= todayManila() : onEmptyClick(d, doctorId ? Number(doctorId) : undefined)) : undefined}
          dayClass={monthDayClass || ((d) => (clinicDay(d) && !clinicDay(d).isOpen ? 'closed' : ''))}
          renderDay={renderMonthDay ? (date) => renderMonthDay(date, {
            items: list.filter((a) => a.date === date), leave: leave.data, clinicDay: clinicDay(date), openAppointment: setOpenId,
          }) : (date) => {
            const items = list.filter((a) => a.date === date);
            const away = shownDoctors.filter((d) => leavesOn(leave.data, d.id, date).length);
            return (
              <>
                {away.map((d) => {
                  const waiting = leavesOn(leave.data, d.id, date).every((l) => l.status === 'pending');
                  return <span key={d.id} className={`mg-leave${waiting ? ' pending' : ''}`}>{d.name} {waiting ? 'asked for leave' : 'on leave'}</span>;
                })}
                {items.slice(0, 3).map((a) => (
                  <button key={a.id} type="button" className={`mg-ev st-${a.status}`} style={{ borderLeftColor: doctorColor(doctors, a.doctorId) }} onClick={() => setOpenId(a.id)}
                    title={`${fmtTime(a.startTime)} ${a.service?.name} · ${a.patientName} · ${STATUS_LABELS[a.status]}`}>
                    <span className="mg-ev-service">{a.service?.name}</span>
                    <span className="mg-ev-who">{fmtTime(a.startTime)} · {a.patientName}{a.status !== 'confirmed' ? ` · ${STATUS_LABELS[a.status]}` : ''}</span>
                  </button>
                ))}
                {items.length > 3 && (
                  <button type="button" className="mg-more" onClick={() => { setCursor(date); setView('day'); }}>+{items.length - 3} more</button>
                )}
              </>
            );
          }}
        />
      )}

      {view !== 'month' && (
        <div className="time-grid">
          <div className="tg-head">
            <div className="tg-gutter" />
            {view === 'day'
              ? shownDoctors.map((d) => <div key={d.id} className="tg-colhead"><i style={{ background: doctorColor(doctors, d.id) }} />{d.name}</div>)
              : weekDays(cursor).map((d) => (
                <button key={d} type="button" className={`tg-colhead day${d === todayManila() ? ' today' : ''}`} onClick={() => { setCursor(d); setView('day'); }}>
                  {fmtDate(d, { weekday: 'short' })} <strong>{Number(d.slice(8))}</strong>
                </button>
              ))}
          </div>
          <div className="tg-body">
            <div className="tg-gutter" style={{ height }}>
              {hours.map((m) => <span key={m} style={{ top: (m - dayStart) * PX_PER_MIN }}>{fmtTime(fromMin(m))}</span>)}
            </div>
            {view === 'day'
              ? shownDoctors.map((d) => column(`${cursor}-${d.id}`, cursor, list.filter((a) => a.date === cursor && a.doctorId === d.id), shadesFor(cursor, d.id), d.id))
              : weekDays(cursor).map((date) => column(date, date, list.filter((a) => a.date === date),
                shadesFor(date, shownDoctors.length === 1 ? shownDoctors[0].id : null), shownDoctors.length === 1 ? shownDoctors[0].id : undefined))}
          </div>
          {view === 'week' && shownDoctors.length > 1 && (
            <p className="muted small" style={{ margin: '8px 0 0' }}>Tip: choose one doctor above to see their leave and days off shaded, or open a day for one column per doctor.</p>
          )}
        </div>
      )}

      {open && (
        <Modal title="Appointment" onClose={() => setOpenId(null)} wide>
          <AppointmentRow appointment={open} showPatient onChanged={() => appts.reload()} notify={notify} />
          <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => setOpenId(null)}>Close</button></div>
        </Modal>
      )}
    </section>
  );
}

// Red line at the current time (today only).
function NowLine({ dayStart, dayEnd }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const manila = new Date(now.getTime() + 8 * 3600000);
  const min = manila.getUTCHours() * 60 + manila.getUTCMinutes();
  if (min < dayStart || min > dayEnd) return null;
  return <div className="tg-now" style={{ top: (min - dayStart) * PX_PER_MIN }} />;
}
