import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/AuthContext.jsx';
import { api } from '../../services/api.js';
import { checkPatientForm } from '../../lib/patientForm.js';
import { Alert, Field, TextInput } from '../../components/ui.jsx';

// Shown once, when a patient's account has no patient form yet (for example, the sign-up form was
// incomplete). Nothing else in the app opens until it is done.
export default function CompletePatientForm() {
  const { user, setSession } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: user.name || '', birthDate: '', sex: '', phone: user.phone || '', privacyConsent: false });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field) => (v) => setForm({ ...form, [field]: v });

  const submit = async (e) => {
    e.preventDefault();
    const found = checkPatientForm(form);
    setErrors(found);
    if (Object.keys(found).length) { setMessage('Please correct the highlighted fields and try again.'); return; }
    setBusy(true);
    setMessage('');
    try {
      const res = await api.post('/auth/patient-form', { ...form, sex: form.sex || undefined });
      setSession(res.data);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container page form-page">
      <div className="card stack">
        <h1>Your patient form</h1>
        <p className="muted">One last step before you can book: the clinic needs these details on file.</p>
        <Alert>{message}</Alert>
        <form onSubmit={submit} noValidate>
          <TextInput id="name" label="Full name" autoComplete="name" value={form.name} error={errors.name} onChange={set('name')} required />
          <div className="form-grid">
            <TextInput id="birthDate" label="Birth date" type="date" value={form.birthDate} error={errors.birthDate} onChange={set('birthDate')} required />
            <Field id="sex" label="Sex (optional)" error={errors.sex}>
              <select id="sex" value={form.sex} onChange={(e) => set('sex')(e.target.value)}>
                <option value="">Prefer not to say</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <TextInput id="phone" label="Mobile number" type="tel" autoComplete="tel" value={form.phone} error={errors.phone} onChange={set('phone')} required />
          </div>
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={form.privacyConsent} onChange={(e) => set('privacyConsent')(e.target.checked)} />
              I agree that Save &amp; Smile Dental Centre may store my contact and health information to manage my appointments and care.
            </label>
            {errors.privacyConsent && <span className="error" role="alert">{errors.privacyConsent}</span>}
          </div>
          <button className="btn block large" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
        </form>
      </div>
    </main>
  );
}
