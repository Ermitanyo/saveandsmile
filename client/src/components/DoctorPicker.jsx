import { useAsync } from '../hooks/useAsync.js';
import { api } from '../services/api.js';
import { Alert, Spinner } from './ui.jsx';

// Choose a doctor, or "First available" (value 'any'): the server then assigns a free doctor.
export default function DoctorPicker({ value, onChange }) {
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  if (doctors.loading) return <Spinner label="Loading doctors" />;
  if (doctors.error) return <Alert>{doctors.error.message}</Alert>;

  const option = (id, title, sub) => (
    <button key={id} type="button" aria-pressed={String(value) === String(id)} onClick={() => onChange(String(id))}>
      <strong>{title}</strong><span className="muted small">{sub}</span>
    </button>
  );
  return (
    <div className="doctor-pick" role="group" aria-label="Doctor">
      {option('any', 'First available', 'Any doctor who is free')}
      {doctors.data.map((d) => option(d.id, d.name, d.isLeadDoctor ? 'Lead dentist' : 'Associate dentist'))}
    </div>
  );
}
