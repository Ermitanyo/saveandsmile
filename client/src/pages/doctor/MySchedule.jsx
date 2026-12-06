import { useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { addMonths, fmtMonth, fmtTime, monthOf, todayManila } from '../../lib/format.js';
import { dayOfWeek, leavesOn, monthGrid } from '../../lib/calendar.js';
import { Alert, Spinner, Toast } from '../../components/ui.jsx';
import MonthGrid from '../../components/calendar/MonthGrid.jsx';
import LeaveRequestModal from '../../components/calendar/LeaveRequestModal.jsx';
import LeaveList from '../../components/calendar/LeaveList.jsx';

// A doctor's own month: duty hours (the clinic's hours), leave, and how many patients are booked.
// Click a day to request time off; the lead doctor approves it.
export default function MySchedule() {
  const { user } = useAuth();
  const [month, setMonth] = useState(monthOf(todayManila()));
  const [requestDate, setRequestDate] = useState(null);
  const [toast, notify] = useToast();
  const grid = monthGrid(month);
  const [from, to] = [grid[0], grid[41]];

  const clinic = useAsync(async () => (await api.get('/schedules')).data, []);
  const duty = useAsync(async () => (await api.get('/doctors/duty')).data, []);
  const leave = useAsync(async () => (await api.get(`/leave${qs({ doctorId: 'me' })}`)).data, []);
  const appts = useAsync(async () => (await api.get(`/appointments${qs({ from, to, doctorId: 'me' })}`)).data, [from, to]);

  const myDuty = (duty.data || []).find((d) => d.id === user.id);
  const clinicDay = (date) => (clinic.data || []).find((d) => d.dayOfWeek === dayOfWeek(date));
  const today = todayManila();
  const reloadAll = (message) => { if (message) notify(message); setRequestDate(null); leave.reload(); };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div>
          <h1>My schedule</h1>
          <p>You work the clinic&apos;s opening hours on your duty days. Click a day to request time off (whole day, half day or a few hours); the lead doctor approves it.</p>
        </div>
        <button type="button" className="btn" onClick={() => setRequestDate(today)}>+ Request time off</button>
      </div>

      <section className="card cal-card">
        <div className="cal-toolbar">
          <div className="row">
            <button type="button" className="btn secondary small" onClick={() => setMonth(monthOf(today))}>Today</button>
            <button type="button" className="btn ghost small" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">‹</button>
            <button type="button" className="btn ghost small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">›</button>
            <h2 className="cal-title">{fmtMonth(month)}</h2>
          </div>
        </div>
        {(clinic.loading || duty.loading) && <Spinner />}
        <MonthGrid
          month={month}
          onDayClick={(d) => { if (d >= today) setRequestDate(d); }}
          dayClass={(d) => (!clinicDay(d)?.isOpen || (myDuty && !myDuty.days[dayOfWeek(d)]) ? 'closed' : '')}
          renderDay={(date) => {
            const cd = clinicDay(date);
            const mine = leavesOn(leave.data, user.id, date);
            const count = (appts.data || []).filter((a) => a.date === date && !['cancelled', 'expired'].includes(a.status)).length;
            if (!cd || !cd.isOpen) return <span className="mg-tag">Clinic closed</span>;
            if (myDuty && !myDuty.days[dayOfWeek(date)]) return <span className="mg-tag">Day off</span>;
            return (
              <>
                {mine.length === 0 && <span className="mg-tag duty">{fmtTime(cd.openTime)} – {fmtTime(cd.closeTime)}</span>}
                {mine.map((l) => (
                  <span key={l.id} className={`mg-tag ${l.status}`}>
                    {l.allDay ? 'Leave' : `Off ${fmtTime(l.startTime)}–${fmtTime(l.endTime)}`}{l.status === 'pending' ? ' (pending)' : ''}
                  </span>
                ))}
                {count > 0 && <span className="mg-tag">{count} patient{count === 1 ? '' : 's'}</span>}
              </>
            );
          }}
        />
      </section>

      <section className="card">
        <div className="card-title"><h2>My leave requests</h2></div>
        <Alert>{leave.error && leave.error.message}</Alert>
        {leave.data && (
          <LeaveList items={[...leave.data].reverse()} onChanged={() => leave.reload()} notify={notify}
            canWithdraw={(l) => ['pending', 'approved'].includes(l.status) && l.endDate >= today} empty="You have not requested any time off." />
        )}
      </section>

      {requestDate && (
        <LeaveRequestModal date={requestDate} clinicDays={clinic.data} isLead={user.isLeadDoctor}
          onClose={() => setRequestDate(null)} onSaved={reloadAll} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
