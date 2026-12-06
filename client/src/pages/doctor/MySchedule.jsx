import { useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { fmtTime, todayManila } from '../../lib/format.js';
import { dayOfWeek, leavesOn } from '../../lib/calendar.js';
import { Alert, Spinner, Toast } from '../../components/ui.jsx';
import AppointmentCalendar from '../../components/calendar/AppointmentCalendar.jsx';
import LeaveRequestModal from '../../components/calendar/LeaveRequestModal.jsx';
import LeaveList from '../../components/calendar/LeaveList.jsx';

// A doctor's own calendar (Day / Week / Month): duty hours (the clinic's hours), leave, and how many patients are booked.
// Click a day to request time off; the lead doctor approves it.
export default function MySchedule() {
  const { user } = useAuth();
  const [requestDate, setRequestDate] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, notify] = useToast();

  const clinic = useAsync(async () => (await api.get('/schedules')).data, []);
  const duty = useAsync(async () => (await api.get('/doctors/duty')).data, []);
  const leave = useAsync(async () => (await api.get(`/leave${qs({ doctorId: 'me' })}`)).data, []);

  const myDuty = (duty.data || []).find((d) => d.id === user.id);
  const clinicDay = (date) => (clinic.data || []).find((d) => d.dayOfWeek === dayOfWeek(date));
  const today = todayManila();
  const reloadAll = (message) => {
    if (message) notify(message);
    setRequestDate(null); leave.reload(); setRefreshKey((k) => k + 1);
  };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div>
          <h1>My schedule</h1>
          <p>You work the clinic&apos;s opening hours on your duty days. Click a day to request time off (whole day, half day or a few hours); the lead doctor approves it.</p>
        </div>
      </div>

      {clinic.data && duty.data && (
        <AppointmentCalendar
          doctors={[{ id: user.id, name: user.displayName || user.name }]}
          lockDoctor
          initialView="week"
          leaveStatus="approved,pending"
          refreshKey={refreshKey}
          notify={notify}
          onEmptyClick={(d) => setRequestDate(d)}
          actionLabel="+ Request time off"
          onAction={() => setRequestDate(today)}
          hint="Click an empty part of any day (Day, Week or Month) to request time off for it. Click a date number to open that day."
          monthDayClass={(d) => (!clinicDay(d)?.isOpen || (myDuty && !myDuty.days[dayOfWeek(d)]) ? 'closed' : '')}
          renderMonthDay={(date, { items, leave: monthLeave, clinicDay: cd, openAppointment }) => {
            const mine = leavesOn(monthLeave, user.id, date);
            const booked = items.filter((a) => a.doctorId === user.id);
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
                {booked.slice(0, 2).map((a) => (
                  <button key={a.id} type="button" className={`mg-ev st-${a.status}`} onClick={() => openAppointment(a.id)}>
                    <span className="mg-ev-service">{a.service?.name}</span>
                    <span className="mg-ev-who">{fmtTime(a.startTime)} · {a.patientName}</span>
                  </button>
                ))}
                {booked.length > 2 && <span className="mg-tag">+{booked.length - 2} more</span>}
              </>
            );
          }}
        />
      )}
      {(clinic.loading || duty.loading) && <Spinner />}

      <section className="card">
        <div className="card-title"><h2>My leave requests</h2></div>
        <Alert>{leave.error && leave.error.message}</Alert>
        {leave.data && (
          <LeaveList items={[...leave.data].reverse()} onChanged={() => reloadAll()} notify={notify}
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
