import AdminTabs from '../../components/AdminTabs.jsx';
import { useState } from 'react';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { Alert, Field, Modal, Spinner, TextInput, Toast } from '../../components/ui.jsx';
import { peso } from '../../lib/format.js';

function ServiceModal({ service, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: service?.name || '', description: service?.description || '', durationMinutes: service?.durationMinutes || 30,
    price: service?.price ?? '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      const body = { ...form, durationMinutes: Number(form.durationMinutes), description: form.description || undefined, price: form.price === '' ? null : Number(form.price) };
      if (service) await api.put(`/services/${service.id}`, body);
      else await api.post('/services', body);
      onSaved();
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={service ? 'Edit service' : 'Add service'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <TextInput id="sv-name" label="Service name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} error={errors.name} required />
        <Field id="sv-desc" label="Description" error={errors.description}>
          <textarea id="sv-desc" maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <TextInput id="sv-dur" label="Duration (minutes)" type="number" min={15} max={480} step={5} value={form.durationMinutes}
          onChange={(v) => setForm({ ...form, durationMinutes: v })} error={errors.durationMinutes} hint="Used to work out which time slots are free." required />
        <TextInput id="sv-price" label="Price (PHP, optional)" type="number" min={0} step="0.01" value={form.price}
          onChange={(v) => setForm({ ...form, price: v })} error={errors.price} hint="Shown to patients as a guide. Paid at the clinic; only the booking fee is paid online." />
        <Alert>{message}</Alert>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save service'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Services() {
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/services/all')).data, []);
  const [editing, setEditing] = useState(null); // service | 'new' | null
  const [toast, notify] = useToast();

  const toggle = async (s) => {
    try {
      await api.patch(`/services/${s.id}/status`, { isActive: !s.isActive });
      notify(s.isActive ? 'Service hidden from booking' : 'Service available for booking');
      reload();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  return (
    <main className="container page stack">
      <AdminTabs />
      <div className="page-header">
        <div><h1>Dental services</h1><p>Services patients can book. Duration controls the time slots.</p></div>
        <button type="button" className="btn" onClick={() => setEditing('new')}>+ Add service</button>
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Service</th><th>Duration</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id}>
                  <td className="cell-title"><strong>{s.name}</strong><div className="muted small">{s.description}</div></td>
                  <td data-label="Duration">{s.durationMinutes} min</td>
                  <td data-label="Price">{s.price !== null && s.price !== undefined ? peso(s.price) : '—'}</td>
                  <td data-label="Status"><span className={`status ${s.isActive ? 'confirmed' : 'cancelled'}`}>{s.isActive ? 'Active' : 'Hidden'}</span></td>
                  <td className="actions">
                    <button type="button" className="btn secondary small" onClick={() => setEditing(s)}>Edit</button>
                    <button type="button" className="btn secondary small" onClick={() => toggle(s)}>{s.isActive ? 'Hide' : 'Show'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <ServiceModal service={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); notify('Service saved'); reload(); }} />
      )}
      <Toast toast={toast} />
    </main>
  );
}
