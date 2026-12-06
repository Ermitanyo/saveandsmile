import { useState } from 'react';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { fmtDate, todayManila } from '../../lib/format.js';
import { Alert, ConfirmDialog, Empty, Spinner, TextInput, Toast } from '../../components/ui.jsx';
import WeeklyHours from '../../components/WeeklyHours.jsx';

function DaysOff({ notify }) {
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/doctors/me/schedule')).data.timeOff, []);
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
      const res = await api.post('/doctors/me/time-off', { date: form.date, reason: form.reason || undefined });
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
      await api.delete(`/doctors/me/time-off/${removing.id}`);
      notify('Day off removed');
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="card-title"><h2>My days off</h2></div>
      <form className="form-grid" onSubmit={add} noValidate>
        <TextInput id="to-date" label="Date" type="date" min={todayManila()} value={form.date} onChange={(v) => setForm({ ...form, date: v })} error={errors.date} required />
        <TextInput id="to-reason" label="Reason (optional, staff only)" value={form.reason} onChange={(v) => setForm({ ...form, reason: v })} error={errors.reason} />
        <div className="field"><span className="label" aria-hidden="true">&nbsp;</span><button type="submit" className="btn" disabled={busy || !form.date}>Add day off</button></div>
      </form>
      <Alert>{message}</Alert>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && data.length === 0 && <Empty>No upcoming days off.</Empty>}
      {data && data.map((t) => (
        <div key={t.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div><strong>{fmtDate(t.date)}</strong> <span className="muted">{t.reason}</span></div>
          <button type="button" className="btn secondary small" onClick={() => setRemoving(t)}>Remove</button>
        </div>
      ))}
      {removing && (
        <ConfirmDialog title="Remove this day off?" message={`Patients will be able to book you on ${fmtDate(removing.date)} again.`}
          confirmLabel="Yes, remove" busy={busy} onCancel={() => setRemoving(null)} onConfirm={remove} />
      )}
    </div>
  );
}

export default function MySchedule() {
  const [toast, notify] = useToast();
  return (
    <main className="container page stack">
      <div className="page-header"><div><h1>My schedule</h1><p>Your own working hours and days off. Patients can only book you inside the clinic's opening hours.</p></div></div>
      <WeeklyHours title="My weekly hours" notify={notify}
        hint="Untick a day you do not work. Leave break times empty if you have no break."
        load={async () => (await api.get('/doctors/me/schedule')).data.days}
        save={(days) => api.put('/doctors/me/schedule', { days })} />
      <DaysOff notify={notify} />
      <Toast toast={toast} />
    </main>
  );
}
