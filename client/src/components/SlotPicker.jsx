import { useEffect, useMemo, useState } from 'react';
import { api, qs } from '../services/api.js';
import { addMonths, fmtDate, fmtMonth, fmtTime, monthOf, todayManila } from '../lib/format.js';
import { Alert, Spinner } from './ui.jsx';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
// Times are grouped so a long list is easy to scan.
const PARTS = [['Morning', 0, 12 * 60], ['Afternoon', 12 * 60, 17 * 60], ['Evening', 17 * 60, 24 * 60]];
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// Calendar + time slots for one service and one doctor.
// The server decides which dates and times are free.
export default function SlotPicker({ serviceId, doctorId, value, onChange, excludeAppointmentId }) {
  const thisMonth = monthOf(todayManila());
  const [month, setMonth] = useState(value?.date ? monthOf(value.date) : thisMonth);
  const [dates, setDates] = useState(new Set());
  const [slots, setSlots] = useState([]);
  const [loadingDates, setLoadingDates] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState('');

  const selectedDate = value?.date || '';

  useEffect(() => {
    if (!serviceId || !doctorId) return undefined;
    let cancelled = false;
    setLoadingDates(true);
    setError('');
    api.get(`/availability/dates${qs({ serviceId, month, doctorId, excludeAppointmentId })}`)
      .then((res) => { if (!cancelled) setDates(new Set(res.data.dates)); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoadingDates(false); });
    return () => { cancelled = true; };
  }, [serviceId, month, doctorId, excludeAppointmentId]);

  useEffect(() => {
    if (!serviceId || !doctorId || !selectedDate) { setSlots([]); return undefined; }
    let cancelled = false;
    setLoadingSlots(true);
    api.get(`/availability/slots${qs({ serviceId, date: selectedDate, doctorId, excludeAppointmentId })}`)
      .then((res) => { if (!cancelled) setSlots(res.data.slots); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoadingSlots(false); });
    return () => { cancelled = true; };
  }, [serviceId, selectedDate, doctorId, excludeAppointmentId]);

  const cells = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const prevDays = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
    // Whole weeks: the first row starts with the last days of the previous month and the last row
    // ends with the first days of the next month (shown faded, not clickable), so there are no gaps.
    const lead = Array.from({ length: first }, (_, i) => ({ other: true, day: prevDays - first + 1 + i }));
    const own = Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
    const tail = Array.from({ length: (7 - ((first + days) % 7)) % 7 }, (_, i) => ({ other: true, day: i + 1 }));
    return [...lead, ...own, ...tail];
  }, [month]);

  return (
    <div className="slot-picker">
      <div>
        <h3>Choose a date</h3>
        <div className="calendar">
          <div className="cal-head">
            <button type="button" className="btn secondary small" onClick={() => setMonth(addMonths(month, -1))} disabled={month <= thisMonth} aria-label="Previous month">‹</button>
            <strong>{fmtMonth(month)}</strong>
            <button type="button" className="btn secondary small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">›</button>
          </div>
          <div className="cal-grid">
            {DOW.map((d, i) => <div key={i} className="cal-dow" aria-hidden="true">{d}</div>)}
            {cells.map((date, i) => {
              if (typeof date !== 'string') return <div key={`o${i}`} className="cal-day other-month" aria-hidden="true">{date.day}</div>;
              const available = dates.has(date);
              const selected = date === selectedDate;
              return (
                <button
                  key={date} type="button" disabled={!available}
                  className={`cal-day${available ? ' available' : ''}${selected ? ' selected' : ''}`}
                  aria-label={`${fmtDate(date)}${available ? ', available' : ', not available'}`}
                  aria-pressed={selected}
                  onClick={() => onChange({ date, startTime: '' })}
                >
                  {Number(date.slice(8))}
                </button>
              );
            })}
          </div>
          {loadingDates && <p className="muted small">Checking availability…</p>}
          {!loadingDates && dates.size === 0 && <p className="muted small">No free dates this month. Try the next month.</p>}
        </div>
      </div>

      <div className="slot-times">
        <h3>Choose a time</h3>
        {error && <Alert>{error}</Alert>}
        {!selectedDate && <p className="muted">Pick a highlighted date first.</p>}
        {selectedDate && loadingSlots && <Spinner label="Loading times" />}
        {selectedDate && !loadingSlots && slots.length === 0 && <p className="muted">No times left on {fmtDate(selectedDate)}. Please pick another date.</p>}
        {selectedDate && !loadingSlots && slots.length > 0 && (
          <>
            <p className="muted small">
              {fmtDate(selectedDate)} (Philippine time) · Start times; this service takes {minutes(slots[0].endTime) - minutes(slots[0].startTime)} minutes.
            </p>
            <div className="slot-scroll">
              {PARTS.map(([label, from, to]) => {
                const part = slots.filter((s) => minutes(s.startTime) >= from && minutes(s.startTime) < to);
                if (!part.length) return null;
                return (
                  <div key={label} className="slot-part">
                    <p className="slot-part-label">{label}</p>
                    <div className="slots" role="group" aria-label={`${label} times`}>
                      {part.map((s) => (
                        <button
                          key={s.startTime} type="button" aria-pressed={value?.startTime === s.startTime}
                          className={`slot${value?.startTime === s.startTime ? ' selected' : ''}`}
                          onClick={() => onChange({ date: selectedDate, startTime: s.startTime })}
                        >
                          {fmtTime(s.startTime)}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {value?.startTime && slots.find((s) => s.startTime === value.startTime) && (
              <p className="slot-chosen">Your visit: <strong>{fmtTime(value.startTime)} – {fmtTime(slots.find((s) => s.startTime === value.startTime).endTime)}</strong></p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
