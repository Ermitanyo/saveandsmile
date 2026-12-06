import { Field, TextInput } from './ui.jsx';
import { ageFrom } from '../lib/format.js';

export const emptyIdentity = {
  fullName: '', birthDate: '', sex: '', phone: '', email: '', guardianName: '', guardianRelationship: '', guardianPhone: '',
};

export const identityToForm = (r) => {
  const out = { ...emptyIdentity };
  if (!r) return out;
  Object.keys(emptyIdentity).forEach((k) => { if (r[k] !== null && r[k] !== undefined) out[k] = r[k]; });
  return out;
};

export const formToIdentity = (f) => {
  const out = {};
  Object.entries(f).forEach(([k, v]) => { out[k] = v === '' ? null : v; });
  return out;
};

// Who the patient is. For minors (under 18) the accompanying guardian's details are asked too.
export default function PatientIdentityFields({ value, onChange, errors = {}, idPrefix = 'pi', lockName = false }) {
  const set = (field) => (v) => onChange({ ...value, [field]: v });
  const id = (n) => `${idPrefix}-${n}`;
  const age = value.birthDate ? ageFrom(value.birthDate) : '';
  const minor = age !== '' && Number(age) < 18;

  return (
    <fieldset>
      <legend>Patient</legend>
      <div className="form-grid">
        <TextInput id={id('fullName')} label="Full name" value={value.fullName} onChange={set('fullName')} error={errors.fullName} readOnly={lockName} required />
        <TextInput id={id('birthDate')} label="Birth date" type="date" value={value.birthDate} onChange={set('birthDate')} error={errors.birthDate}
          hint={age !== '' ? `Age: ${age}${minor ? ' (minor)' : ''}` : undefined} />
        <Field id={id('sex')} label="Sex" error={errors.sex}>
          <select id={id('sex')} value={value.sex} onChange={(e) => set('sex')(e.target.value)}>
            <option value="">Select…</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <TextInput id={id('phone')} label="Mobile number" type="tel" value={value.phone} onChange={set('phone')} error={errors.phone} />
        <TextInput id={id('email')} label="Email (optional)" type="email" value={value.email} onChange={set('email')} error={errors.email} />
      </div>
      {minor && (
        <>
          <p className="muted small">This patient is a minor. A parent or legal guardian must come to the clinic with them.</p>
          <div className="form-grid">
            <TextInput id={id('guardianName')} label="Parent / guardian name" value={value.guardianName} onChange={set('guardianName')} error={errors.guardianName} />
            <TextInput id={id('guardianRelationship')} label="Relationship" value={value.guardianRelationship} onChange={set('guardianRelationship')} error={errors.guardianRelationship} hint="e.g. Mother, Father, Legal guardian" />
            <TextInput id={id('guardianPhone')} label="Guardian mobile number" type="tel" value={value.guardianPhone} onChange={set('guardianPhone')} error={errors.guardianPhone} />
          </div>
        </>
      )}
    </fieldset>
  );
}
