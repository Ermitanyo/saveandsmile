import { MEDICAL_OPTIONS, DENTAL_OPTIONS } from './PatientInfoForm.jsx';
import { fmtDate } from '../lib/format.js';

const labelOf = (options, key) => (options.find(([k]) => k === key) || [key, key])[1];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// One "label: value" line of the record. Empty values show a dash so gaps are easy to spot.
function Item({ label, children, wide }) {
  const empty = children === null || children === undefined || children === '';
  return (
    <div className={`rv-item${wide ? ' wide' : ''}`}>
      <dt>{label}</dt>
      <dd className={empty ? 'muted' : ''}>{empty ? '—' : children}</dd>
    </div>
  );
}

// The patient's record laid out like the clinic's paper form, for reading.
// Editing uses PatientIdentityFields + PatientInfoForm instead.
export default function PatientRecordView({ record, isMinor }) {
  const medical = (record.medicalHistory || []).filter((k) => k !== 'none'); // 'none' = answered "None of these"
  const dental = record.dentalHistory || [];
  const allergies = [record.allergyFood && `Food: ${record.allergyFood}`, record.allergyDrug && `Drug: ${record.allergyDrug}`].filter(Boolean);

  return (
    <div className="record-view">
      {allergies.length > 0 && (
        <div className="rv-alert" role="note"><strong>Allergies</strong> {allergies.join(' · ')}</div>
      )}

      <section className="rv-section">
        <h3>Patient</h3>
        <dl className="rv-grid">
          <Item label="Full name">{record.fullName}</Item>
          <Item label="Birth date">{record.birthDate ? fmtDate(record.birthDate, { year: 'numeric', month: 'long', day: 'numeric' }) : ''}</Item>
          <Item label="Sex">{cap(record.sex)}</Item>
          <Item label="Mobile number">{record.phone && <a href={`tel:${record.phone}`}>{record.phone}</a>}</Item>
          <Item label="Email">{record.email}</Item>
          <Item label="Civil status">{cap(record.civilStatus)}</Item>
          <Item label="Occupation">{record.occupation}</Item>
          <Item label="Home address" wide>{record.address}</Item>
          <Item label="Telephone">{record.telephone}</Item>
          <Item label="Office address">{record.officeAddress}</Item>
          <Item label="Office telephone">{record.officeTelephone}</Item>
          {isMinor && <Item label="Parent / guardian">{record.guardianName && `${record.guardianName}${record.guardianRelationship ? ` (${record.guardianRelationship})` : ''}${record.guardianPhone ? ` · ${record.guardianPhone}` : ''}`}</Item>}
          <Item label="Responsible for payment">{record.responsiblePerson}</Item>
          <Item label="Emergency contact">{record.emergencyContactName && `${record.emergencyContactName}${record.emergencyContactPhone ? ` · ${record.emergencyContactPhone}` : ''}`}</Item>
        </dl>
      </section>

      <section className="rv-section">
        <h3>Medical history</h3>
        {medical.length === 0
          ? <p className="muted small">{(record.medicalHistory || []).includes('none') ? 'None of the listed conditions.' : 'Not answered yet.'}</p>
          : <div className="rv-chips">{medical.map((k) => <span key={k} className="chip alert-chip">{labelOf(MEDICAL_OPTIONS, k)}</span>)}</div>}
        <dl className="rv-grid">
          <Item label="Other conditions">{record.medicalOther}</Item>
          <Item label="Medication">{record.medications}</Item>
          <Item label="Hospitalization">{record.hospitalizationNotes}</Item>
          <Item label="Attending physician">{record.physicianName && `${record.physicianName}${record.physicianContact ? ` · ${record.physicianContact}` : ''}`}</Item>
        </dl>
      </section>

      <section className="rv-section">
        <h3>Dental history</h3>
        {dental.length === 0
          ? <p className="muted small">Nothing ticked.</p>
          : (
            <div className="rv-chips">
              {dental.map((k) => (
                <span key={k} className="chip info">
                  {labelOf(DENTAL_OPTIONS, k)}{k === 'gingivitis' && record.gingivitisSeverity ? ` (${record.gingivitisSeverity})` : ''}
                </span>
              ))}
            </div>
          )}
        <dl className="rv-grid">
          <Item label="Last dental visit">{record.lastDentalVisit}</Item>
        </dl>
      </section>
    </div>
  );
}
