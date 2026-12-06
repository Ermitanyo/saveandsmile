import { useAsync } from '../hooks/useAsync.js';
import { api } from '../services/api.js';
import { Alert, Spinner } from './ui.jsx';

// Choose the doctor. Every doctor has their own times, so the patient always picks one.
export default function DoctorPicker({ value, onChange }) {
  const doctors = useAsync(async () => (await api.get('/doctors')).data, []);
  if (doctors.loading) return <Spinner label="Loading doctors" />;
  if (doctors.error) return <Alert>{doctors.error.message}</Alert>;

  return (
    <div className="doctor-pick" role="group" aria-label="Doctor">
      {doctors.data.map((d) => (
        <button key={d.id} type="button" aria-pressed={String(value) === String(d.id)} onClick={() => onChange(String(d.id), d)}>
          <strong>{d.name}</strong><span className="muted small">{d.isLeadDoctor ? 'Lead dentist' : 'Associate dentist'}</span>
        </button>
      ))}
    </div>
  );
}
