import { useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { DAY_NAMES, addMonths, fmtMonth, fmtTime, monthOf, todayManila } from '../../lib/format.js';
import { dayOfWeek, doctorColor, leavesOn, monthGrid } from '../../lib/calendar.js';
import { Alert, Spinner, Toast } from '../../components/ui.jsx';
import MonthGrid from '../../components/calendar/MonthGrid.jsx';
import LeaveRequestModal from '../../components/calendar/LeaveRequestModal.jsx';
import LeaveList from '../../components/calendar/LeaveList.jsx';

// Lead doctor: approve leave, see the whole team's month, set each doctor's regular duty days.
function DutyDays({ doctors, onSaved, notify }) {
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const daysOf = (d) => draft[d.id] || d.days;
  const toggle = (d, i) => setDraft({ ...draft, [d.id]: daysOf(d).map((v, j) => (j === i ? !v : v)) });
  const save = async (d) => {
    setBusy(d.id); setError('');
    try {
      const res = await api.put(`/doctors/${d.id}/duty`, { days: daysOf(d) });
      notify(res.message); setDraft({ ...draft, [d.id]: undefined }); onSaved();
    } catch (e) { setError(e.message); } finally { setBusy(null); }
  };
  return (
    <section className="card">
      <div className="card-title"><h2>Regular duty days</h2></div>
      <p className="muted small">Doctors work the clinic&apos;s opening hours on the days ticked here. Untick a weekday for a doctor&apos;s regular day off.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Doctor</th>{DAY_NAMES.map((n) => <th key={n}>{n.slice(0, 3)}</th>)}<th><span className="sr-only">Save</span></th></tr></thead>
          <tbody>
            {doctors.map((d) => (
              <tr key={d.id}>
                <td className="cell-title">{d.name}</td>
                {daysOf(d).map((on, i) => (
                  <td key={i} data-label={DAY_NAMES[i]}>
                    <input type="checkbox" aria-label={`${d.name} works on ${DAY_NAMES[i]}`} checked={on} onChange={() => toggle(d, i)} />
                  </td>
                ))}
                <td><button type="button" className="btn small" disabled={!draft[d.id] || busy === d.id} onClick={() => save(d)}>{busy === d.id ? 'Saving…' : 'Save'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Alert>{error}</Alert>
    </section>
  );
}

export default function DoctorSchedules() {
  const [month, setMonth] = useState(monthOf(todayManila()));
  const [adding, setAdding] = useState(null);
  const [toast, notify] = useToast();
  const grid = monthGrid(month);
  const today = todayManila();

  const clinic = useAsync(async () => (await api.get('/schedules')).data, []);
  const duty = useAsync(async () => (await api.get('/doctors/duty')).data, []);
  const pending = useAsync(async () => (await api.get('/leave?status=pending')).data, []);
  const monthLeave = useAsync(async () => (await api.get(`/leave${qs({ from: grid[0], to: grid[41], status: 'approved,pending' })}`)).data, [month]);
  const upcoming = useAsync(async () => (await api.get(`/leave${qs({ from: today, status: 'approved' })}`)).data, []);

  const doctors = duty.data || [];
  const reload = (message) => {
    if (message) notify(message);
    setAdding(null); pending.reload(); monthLeave.reload(); upcoming.reload();
  };
  const clinicDay = (date) => (clinic.data || []).find((d) => d.dayOfWeek === dayOfWeek(date));

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Doctor schedules</h1><p>Approve time off, see who is in each day, and set regular duty days. Approved leave is removed from patient booking straight away.</p></div>
        <button type="button" className="btn" onClick={() => setAdding(today)}>+ Add leave for a doctor</button>
      </div>

      <section className="card">
        <div className="card-title"><h2>Waiting for your approval{pending.data && pending.data.length ? ` (${pending.data.length})` : ''}</h2></div>
        {pending.loading && !pending.data && <Spinner />}
        <Alert>{pending.error && pending.error.message}</Alert>
        {pending.data && <LeaveList items={pending.data} showDoctor canReview onChanged={() => reload()} notify={notify} empty="No requests waiting." />}
      </section>

      <section className="card cal-card">
        <div className="cal-toolbar">
          <div className="row">
            <button type="button" className="btn secondary small" onClick={() => setMonth(monthOf(today))}>Today</button>
            <button type="button" className="btn ghost small" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">‹</button>
            <button type="button" className="btn ghost small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">›</button>
            <h2 className="cal-title">{fmtMonth(month)}</h2>
          </div>
          <div className="cal-legend" style={{ margin: 0 }}>
            {doctors.map((d) => <span key={d.id}><i style={{ background: doctorColor(doctors, d.id) }} />{d.name}</span>)}
          </div>
        </div>
        <MonthGrid
          month={month}
          onDayClick={(d) => { if (d >= today) setAdding(d); }}
          dayClass={(d) => (!clinicDay(d)?.isOpen ? 'closed' : '')}
          renderDay={(date) => {
            if (!clinicDay(date)?.isOpen) return <span className="mg-tag">Clinic closed</span>;
            return doctors.map((d) => {
              const off = !d.days[dayOfWeek(date)];
              const l = leavesOn(monthLeave.data, d.id, date)[0];
              if (!off && !l) return null;
              const text = off ? 'day off' : l.allDay ? 'leave' : `off ${fmtTime(l.startTime)}–${fmtTime(l.endTime)}`;
              return (
                <span key={d.id} className={`mg-tag ${l ? l.status : ''}`} style={{ borderLeft: `3px solid ${doctorColor(doctors, d.id)}` }}>
                  {d.name.replace(/\s*\(demo\)/, '')}: {text}{l && l.status === 'pending' ? ' ?' : ''}
                </span>
              );
            });
          }}
        />
        <p className="muted small" style={{ marginTop: 8 }}>Only doctors who are away are listed on a day; everyone else is on duty. “?” = waiting for approval.</p>
      </section>

      <section className="card">
        <div className="card-title"><h2>Upcoming approved leave</h2></div>
        {upcoming.data && <LeaveList items={upcoming.data} showDoctor onChanged={() => reload()} notify={notify}
          canWithdraw={() => true} empty="No upcoming leave." />}
      </section>

      {duty.data && <DutyDays doctors={doctors} onSaved={() => duty.reload()} notify={notify} />}

      {adding && (
        <LeaveRequestModal date={adding} clinicDays={clinic.data} doctors={doctors.filter((d) => !d.isLeadDoctor)} isLead
          onClose={() => setAdding(null)} onSaved={reload} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
