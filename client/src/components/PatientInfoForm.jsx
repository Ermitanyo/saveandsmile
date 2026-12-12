import { TextInput, MobileInput, Field } from './ui.jsx';

// The clinic's paper patient form, in digital form.
export const MEDICAL_OPTIONS = [
  ['hospitalization', 'Hospitalization'], ['cns_disorder', 'CNS disorder'], ['cvs_disorder', 'CVS disorder'],
  ['lung_respiratory', 'Lung / respiratory disorder'], ['thyroid_gland', 'Thyroid gland disorder'], ['gi_disorder', 'GI disorder'],
  ['gut_disorder', 'GUT disorder'], ['hepatitis_liver', 'Hepatitis / liver disorder'], ['heart_disease', 'Heart disease'],
  ['blood_dyscrasias', 'Blood dyscrasias'], ['hypertension', 'Hypertension'], ['pregnancy', 'Pregnancy'],
  ['syncope', 'Syncope (fainting)'], ['diabetes', 'Diabetes'], ['medication', 'Taking medication'],
  ['allergy', 'Allergy'], ['others', 'Others'],
];
export const DENTAL_OPTIONS = [
  ['extraction', 'Previous extraction'], ['anesthesia_reaction', 'Reaction to anesthesia'], ['complication', 'Complication after treatment'],
  ['swelling', 'Swelling'], ['stain', 'Stain'], ['plaque', 'Plaque'], ['calculus', 'Calculus'],
  ['gingivitis', 'Gingivitis'], ['periodontal_disease', 'Periodontal disease'],
];
const CIVIL = ['single', 'married', 'widowed', 'separated', 'other'];

export const emptyProfile = {
  civilStatus: '', occupation: '', address: '', telephone: '', officeAddress: '', officeTelephone: '',
  responsiblePerson: '', emergencyContactName: '', emergencyContactPhone: '', medicalHistory: [], medicalOther: '',
  medications: '', allergyFood: '', allergyDrug: '', hospitalizationNotes: '', physicianName: '', physicianContact: '',
  dentalHistory: [], gingivitisSeverity: '', lastDentalVisit: '',
};

// Turns what the API returned (nulls) into form values (empty strings).
export const profileToForm = (p) => {
  const out = { ...emptyProfile };
  if (!p) return out;
  Object.keys(emptyProfile).forEach((k) => { if (p[k] !== null && p[k] !== undefined) out[k] = p[k]; });
  return out;
};

// Turns form values back into what the API expects (empty string -> null).
export const formToProfile = (f) => {
  const out = {};
  Object.entries(f).forEach(([k, v]) => { out[k] = v === '' ? null : v; });
  return out;
};

// The fields needed before booking online (same list as the server's guardianRules.REQUIRED_PROFILE;
// sex is asked with the name and birth date).
export const REQUIRED_FIELDS = ['address', 'emergencyContactName', 'emergencyContactPhone', 'medicalHistory', 'allergyDrug', 'medications'];

// required = mark the fields needed before booking (patients and guardians). Staff can save a partial form.
export default function PatientInfoForm({ value, onChange, errors = {}, idPrefix = 'pf', required = false }) {
  const set = (field) => (v) => onChange({ ...value, [field]: v });
  const toggle = (field, key) => (e) => {
    const list = new Set(value[field]);
    if (e.target.checked) list.add(key); else list.delete(key);
    if (field === 'medicalHistory' && e.target.checked) {
      // "None of these" and the conditions exclude each other.
      if (key === 'none') { list.clear(); list.add('none'); } else list.delete('none');
    }
    onChange({ ...value, [field]: [...list] });
  };
  const id = (n) => `${idPrefix}-${n}`;
  const err = (n) => errors[n];
  const req = (n) => required && REQUIRED_FIELDS.includes(n);

  return (
    <>
      <fieldset>
        <legend>Personal information</legend>
        <div className="form-grid">
          <Field id={id('civilStatus')} label="Civil status" error={err('civilStatus')}>
            <select id={id('civilStatus')} value={value.civilStatus} onChange={(e) => set('civilStatus')(e.target.value)}>
              <option value="">Select…</option>
              {CIVIL.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
            </select>
          </Field>
          <TextInput id={id('occupation')} label="Occupation" value={value.occupation} onChange={set('occupation')} error={err('occupation')} />
          <TextInput id={id('address')} label="Home address" value={value.address} onChange={set('address')} error={err('address')} required={req('address')} />
          <TextInput id={id('telephone')} label="Telephone" type="tel" value={value.telephone} onChange={set('telephone')} error={err('telephone')} />
          <TextInput id={id('officeAddress')} label="Office address" value={value.officeAddress} onChange={set('officeAddress')} error={err('officeAddress')} />
          <TextInput id={id('officeTelephone')} label="Office telephone" type="tel" value={value.officeTelephone} onChange={set('officeTelephone')} error={err('officeTelephone')} />
          <TextInput id={id('responsiblePerson')} label="Person responsible for payment" value={value.responsiblePerson} onChange={set('responsiblePerson')} error={err('responsiblePerson')} />
          <TextInput id={id('emergencyContactName')} label="In case of emergency, contact" value={value.emergencyContactName} onChange={set('emergencyContactName')} error={err('emergencyContactName')} required={req('emergencyContactName')} />
          <MobileInput id={id('emergencyContactPhone')} label="Emergency contact mobile number" value={value.emergencyContactPhone} onChange={set('emergencyContactPhone')} error={err('emergencyContactPhone')} required={req('emergencyContactPhone')} />
        </div>
      </fieldset>

      <fieldset>
        <legend>Medical history{required && <span className="req-mark" aria-hidden="true"> *</span>}</legend>
        <p className="muted small">Tick anything that applies{required ? ', or "None of these"' : ''}. This helps the dentist prepare for the visit.{required && <strong> Required before booking.</strong>}</p>
        {err('medicalHistory') && <p className="field-error" role="alert">Tick the conditions that apply, or &quot;None of these&quot;.</p>}
        <div className="checks" role="group" aria-label="Medical history">
          {MEDICAL_OPTIONS.map(([key, label]) => (
            <label key={key} className="check">
              <input type="checkbox" checked={value.medicalHistory.includes(key)} onChange={toggle('medicalHistory', key)} /> {label}
            </label>
          ))}
          <label className="check none-check">
            <input type="checkbox" checked={value.medicalHistory.includes('none')} onChange={toggle('medicalHistory', 'none')} /> <strong>None of these</strong>
          </label>
        </div>
        <div className="form-grid" style={{ marginTop: 14 }}>
          <TextInput id={id('medicalOther')} label="Other conditions" value={value.medicalOther} onChange={set('medicalOther')} error={err('medicalOther')} />
          <TextInput id={id('medications')} label="Medication taken" value={value.medications} onChange={set('medications')} error={err('medications')} required={req('medications')} hint={required ? 'Write "None" if none.' : undefined} />
          <TextInput id={id('allergyFood')} label="Food allergy" value={value.allergyFood} onChange={set('allergyFood')} error={err('allergyFood')} />
          <TextInput id={id('allergyDrug')} label="Drug allergy" value={value.allergyDrug} onChange={set('allergyDrug')} error={err('allergyDrug')} required={req('allergyDrug')} hint={required ? 'Write "None" if none.' : undefined} />
          <TextInput id={id('hospitalizationNotes')} label="Hospitalization (date and reason)" value={value.hospitalizationNotes} onChange={set('hospitalizationNotes')} error={err('hospitalizationNotes')} />
          <TextInput id={id('physicianName')} label="Attending physician" value={value.physicianName} onChange={set('physicianName')} error={err('physicianName')} />
          <TextInput id={id('physicianContact')} label="Physician contact / address" value={value.physicianContact} onChange={set('physicianContact')} error={err('physicianContact')} />
        </div>
      </fieldset>

      <fieldset>
        <legend>Dental history</legend>
        <div className="checks" role="group" aria-label="Dental history">
          {DENTAL_OPTIONS.map(([key, label]) => (
            <label key={key} className="check">
              <input type="checkbox" checked={value.dentalHistory.includes(key)} onChange={toggle('dentalHistory', key)} /> {label}
            </label>
          ))}
        </div>
        <div className="form-grid" style={{ marginTop: 14 }}>
          {value.dentalHistory.includes('gingivitis') && (
            <Field id={id('gingivitisSeverity')} label="Gingivitis severity" error={err('gingivitisSeverity')}>
              <select id={id('gingivitisSeverity')} value={value.gingivitisSeverity} onChange={(e) => set('gingivitisSeverity')(e.target.value)}>
                <option value="">Select…</option>
                <option value="mild">Mild</option>
                <option value="moderate">Moderate</option>
                <option value="severe">Severe</option>
              </select>
            </Field>
          )}
          <TextInput id={id('lastDentalVisit')} label="Last dental visit" value={value.lastDentalVisit} onChange={set('lastDentalVisit')} error={err('lastDentalVisit')} hint="For example: March 2025" />
        </div>
      </fieldset>
    </>
  );
}
