import AdminTabs from '../../components/AdminTabs.jsx';
import { useEffect, useState } from 'react';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { fmtDate, todayManila } from '../../lib/format.js';
import WeeklyHours from '../../components/WeeklyHours.jsx';
import { Alert, ConfirmDialog, Empty, Spinner, TextInput, Toast } from '../../components/ui.jsx';

const SETTING_LABELS = {
  slotIntervalMinutes: ['Slot interval (minutes)', 'How often an appointment can start, e.g. 30 = 9:00, 9:30, 10:00…'],
  minNoticeHours: ['Minimum notice (hours)', 'Patients cannot book slots that start sooner than this.'],
  maxAdvanceDays: ['Booking window (days)', 'How far ahead patients may book.'],
  cancellationCutoffHours: ['Free reschedule until (hours before)', 'Patients can move their visit online until this many hours before it. Later, they call the clinic.'],
  maxActivePerPatient: ['Open appointments per patient', 'Active appointments one patient may hold at once.'],
  bookingFeeAmount: ['Deposit (PHP)', 'Paid online when booking; deducted from the treatment bill. Kept if the patient misses the visit.'],
  holdMinutes: ['Unpaid hold (minutes)', 'An unpaid online booking keeps the time slot this long, then expires.'],
  graceMinutes: ['Grace period (minutes)', 'A patient within this time after the start is "late"; after it, staff can record a no-show.'],
};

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
      const body = { bookingFeeEnabled: Number(form.bookingFeeEnabled) ? 1 : 0 };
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
      <div className="card-title"><h2>Booking rules and deposit</h2></div>
      <label className="check" style={{ marginBottom: 12 }}>
        <input type="checkbox" checked={Boolean(Number(form.bookingFeeEnabled))} onChange={(e) => setForm({ ...form, bookingFeeEnabled: e.target.checked ? 1 : 0 })} />
        Online bookings pay a deposit through Xendit when booking (bookings made by the clinic pay it at the desk)
      </label>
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
      <div className="card-title"><h2>Clinic holidays &amp; closed dates (all doctors)</h2></div>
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
      <AdminTabs />
      <div className="page-header"><div><h1>Clinic settings</h1><p>Clinic-wide opening hours, holidays, booking rules and the deposit. Each doctor sets their own hours inside these.</p></div></div>
      <WeeklyHours title="Clinic opening hours" notify={notify}
        hint="Doctors can only be booked inside these hours. Leave break times empty if there is no clinic-wide break."
        load={async () => (await api.get('/schedules')).data}
        save={(days) => api.put('/schedules', { days })} />
      <BookingRules notify={notify} />
      <BlockedDates notify={notify} />
      <Toast toast={toast} />
    </main>
  );
}
