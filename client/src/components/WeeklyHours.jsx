import { useEffect, useState } from 'react';
import { DAY_NAMES } from '../lib/format.js';
import { Alert, Spinner } from './ui.jsx';

// Editable 7-day table (open?, opens, closes, break). Used for clinic hours and for each doctor's hours.
// load() must resolve to the 7 days; save(days) sends them back.
export default function WeeklyHours({ title, hint, load, save, notify }) {
  const [days, setDays] = useState(null);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load().then((list) => setDays(list.map((d) => ({ ...d, breakStart: d.breakStart || '', breakEnd: d.breakEnd || '' }))))
      .catch((e) => setMessage(e.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (i, field, value) => setDays(days.map((d, idx) => (idx === i ? { ...d, [field]: value } : d)));

  const submit = async () => {
    setBusy(true);
    setMessage('');
    setErrors({});
    try {
      await save(days.map((d) => ({ ...d, breakStart: d.breakStart || null, breakEnd: d.breakEnd || null })));
      notify('Hours saved');
    } catch (e) {
      setErrors(e.errors || {});
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!days) return message ? <Alert>{message}</Alert> : <Spinner />;
  return (
    <div className="card">
      <div className="card-title"><h2>{title}</h2></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Day</th><th>Open</th><th>From</th><th>To</th><th>Break from</th><th>Break to</th></tr></thead>
          <tbody>
            {days.map((d, i) => (
              <tr key={d.dayOfWeek}>
                <td className="cell-title"><strong>{DAY_NAMES[d.dayOfWeek]}</strong></td>
                <td data-label="Open"><input type="checkbox" aria-label={`${DAY_NAMES[d.dayOfWeek]} open`} checked={d.isOpen} onChange={(e) => update(i, 'isOpen', e.target.checked)} /></td>
                <td data-label="From"><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} from`} value={d.openTime} disabled={!d.isOpen} onChange={(e) => update(i, 'openTime', e.target.value)} /></td>
                <td data-label="To"><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} to`} value={d.closeTime} disabled={!d.isOpen} onChange={(e) => update(i, 'closeTime', e.target.value)} /></td>
                <td data-label="Break from"><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} break start`} value={d.breakStart} disabled={!d.isOpen} onChange={(e) => update(i, 'breakStart', e.target.value)} /></td>
                <td data-label="Break to"><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} break end`} value={d.breakEnd} disabled={!d.isOpen} onChange={(e) => update(i, 'breakEnd', e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">{hint || 'Leave break times empty if there is no break. Times are Philippine time.'}</p>
      <Alert>{message}</Alert>
      {Object.values(errors).map((m) => <Alert key={m}>{m}</Alert>)}
      <button type="button" className="btn" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save hours'}</button>
    </div>
  );
}
