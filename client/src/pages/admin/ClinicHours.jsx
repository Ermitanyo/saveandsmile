import { useEffect, useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { DAY_NAMES, fmtDate, todayManila } from '../../lib/format.js';
import { Alert, ConfirmDialog, Empty, Spinner, TextInput, Toast } from '../../components/ui.jsx';

const SETTING_LABELS = {
  slotIntervalMinutes: ['Slot interval (minutes)', 'How often an appointment can start, e.g. 30 = 9:00, 9:30, 10:00…'],
  minNoticeHours: ['Minimum notice (hours)', 'Patients cannot book slots that start sooner than this.'],
  maxAdvanceDays: ['Booking window (days)', 'How far ahead patients may book.'],
  cancellationCutoffHours: ['Cancellation cutoff (hours)', 'Patients can cancel confirmed appointments only this long before.'],
  maxActivePerPatient: ['Open appointments per patient', 'Pending or confirmed appointments one patient may hold at once.'],
};

function WeeklyHours({ notify }) {
  const [days, setDays] = useState(null);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/schedules').then((res) => setDays(res.data.map((d) => ({ ...d, breakStart: d.breakStart || '', breakEnd: d.breakEnd || '' })))).catch((e) => setMessage(e.message));
  }, []);

  const update = (i, field, value) => setDays(days.map((d, idx) => (idx === i ? { ...d, [field]: value } : d)));

  const save = async () => {
    setBusy(true);
    setMessage('');
    setErrors({});
    try {
      const payload = days.map((d) => ({ ...d, breakStart: d.breakStart || null, breakEnd: d.breakEnd || null }));
      await api.put('/schedules', { days: payload });
      notify('Opening hours saved');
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
      <div className="card-title"><h2>Weekly opening hours</h2></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Day</th><th>Open</th><th>Opens</th><th>Closes</th><th>Break from</th><th>Break to</th></tr></thead>
          <tbody>
            {days.map((d, i) => (
              <tr key={d.dayOfWeek}>
                <td><strong>{DAY_NAMES[d.dayOfWeek]}</strong></td>
                <td><input type="checkbox" aria-label={`${DAY_NAMES[d.dayOfWeek]} open`} checked={d.isOpen} onChange={(e) => update(i, 'isOpen', e.target.checked)} /></td>
                <td><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} opens`} value={d.openTime} disabled={!d.isOpen} onChange={(e) => update(i, 'openTime', e.target.value)} /></td>
                <td><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} closes`} value={d.closeTime} disabled={!d.isOpen} onChange={(e) => update(i, 'closeTime', e.target.value)} /></td>
                <td><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} break start`} value={d.breakStart} disabled={!d.isOpen} onChange={(e) => update(i, 'breakStart', e.target.value)} /></td>
                <td><input type="time" aria-label={`${DAY_NAMES[d.dayOfWeek]} break end`} value={d.breakEnd} disabled={!d.isOpen} onChange={(e) => update(i, 'breakEnd', e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Leave break times empty if there is no lunch break. Times are Philippine time.</p>
      <Alert>{message}</Alert>
      {Object.values(errors).map((m) => <Alert key={m}>{m}</Alert>)}
      <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save opening hours'}</button>
    </div>
  );
}

function BookingRules({ notify }) {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get('/schedules/settings').then((res) => setForm(res.data)).catch((e) => setMessage(e.message)); }, []);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const body = {};
      Object.keys(SETTING_LABELS).forEach((k) => { body[k] = Number(form[k]); });
      const res = await api.put('/schedules/settings', body);
      setForm(res.data);
      notify('Booking rules saved');
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!form) return message ? <Alert>{message}</Alert> : <Spinner />;
  return (
    <form className="card" onSubmit={save} noValidate>
      <div className="card-title"><h2>Booking rules</h2></div>
      <div className="form-grid">
        {Object.entries(SETTING_LABELS).map(([key, [label, hint]]) => (
          <TextInput key={key} id={`rule-${key}`} label={label} hint={hint} type="number" value={form[key]}
            onChange={(v) => setForm({ ...form, [key]: v })} error={errors[key]} />
        ))}
      </div>
      <Alert>{message}</Alert>
      <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save booking rules'}</button>
    </form>
  );
}

function BlockedDates({ notify }) {
  const { data, loading, error, reload } = useAsync(async () => (await api.get(`/schedules/blocked-dates${qs({ from: todayManila() })}`)).data, []);
  const [form, setForm] = useState({ date: '', reason: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const res = await api.post('/schedules/blocked-dates', { date: form.date, reason: form.reason || undefined });
      notify(res.message);
      setForm({ date: '', reason: '' });
      reload();
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/schedules/blocked-dates/${removing.id}`);
      notify('Date is open again');
      setRemoving(null);
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="card-title"><h2>Holidays &amp; closed dates</h2></div>
      <form className="form-grid" onSubmit={add} noValidate>
        <TextInput id="bd-date" label="Date" type="date" min={todayManila()} value={form.date} onChange={(v) => setForm({ ...form, date: v })} error={errors.date} required />
        <TextInput id="bd-reason" label="Reason (optional)" value={form.reason} onChange={(v) => setForm({ ...form, reason: v })} error={errors.reason} hint="e.g. Christmas Day" />
        <div className="field"><span className="label" aria-hidden="true">&nbsp;</span><button type="submit" className="btn" disabled={busy || !form.date}>Block date</button></div>
      </form>
      <Alert>{message}</Alert>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && data.length === 0 && <Empty>No upcoming closed dates.</Empty>}
      {data && data.map((b) => (
        <div key={b.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div><strong>{fmtDate(b.date)}</strong> <span className="muted">{b.reason}</span></div>
          <button type="button" className="btn secondary small" onClick={() => setRemoving(b)}>Reopen</button>
        </div>
      ))}
      {removing && (
        <ConfirmDialog title="Reopen this date?" message={`${fmtDate(removing.date)} will be available for booking again.`}
          confirmLabel="Yes, reopen" busy={busy} onCancel={() => setRemoving(null)} onConfirm={remove} />
      )}
    </div>
  );
}

export default function ClinicHours() {
  const [toast, notify] = useToast();
  return (
    <main className="container page stack">
      <div className="page-header"><div><h1>Clinic hours &amp; booking rules</h1><p>Changes apply to new bookings straight away.</p></div></div>
      <WeeklyHours notify={notify} />
      <BookingRules notify={notify} />
      <BlockedDates notify={notify} />
      <Toast toast={toast} />
    </main>
  );
}
