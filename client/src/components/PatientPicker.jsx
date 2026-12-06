import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../services/api.js';
import { ageFrom } from '../lib/format.js';

// Search box + result list for choosing a patient (front desk). Results appear after 2 letters.
// value = the chosen patient (or null); onChange(patient | null).
export default function PatientPicker({ value, onChange, id = 'patient-search', label = 'Patient' }) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const term = search.trim();

  useEffect(() => {
    if (value || term.length < 2) { setRows([]); return undefined; }
    setLoading(true);
    const t = setTimeout(() => {
      api.get(`/patients${qs({ search: term, pageSize: 8 })}`)
        .then((res) => setRows(res.data.items))
        .catch(() => setRows([]))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [term, value]);

  if (value) {
    const age = ageFrom(value.birthDate);
    return (
      <div className="picked-patient">
        <div>
          <span className="label">{label}</span>
          <strong>{value.fullName}</strong>
          <span className="muted small">{age !== '' ? ` · ${age} yrs` : ''}{value.phone ? ` · ${value.phone}` : ''}</span>
          {age !== '' && Number(age) < 18 && <span className="chip minor" style={{ marginLeft: 6 }}>Minor</span>}
        </div>
        <button type="button" className="btn secondary small" onClick={() => { onChange(null); setSearch(''); }}>Change</button>
      </div>
    );
  }

  return (
    <div className="patient-picker">
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} type="search" autoComplete="off" placeholder="Type a name, mobile number or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
      {term.length >= 2 && (
        <div className="picker-results" role="listbox" aria-label="Matching patients">
          {loading && <p className="muted small picker-empty">Searching…</p>}
          {!loading && rows.length === 0 && (
            <p className="muted small picker-empty">No patient matches “{term}”. <Link to="/staff/patients" state={{ register: true }}>Register a new patient</Link></p>
          )}
          {!loading && rows.map((p) => {
            const age = ageFrom(p.birthDate);
            return (
              <button key={p.id} type="button" role="option" aria-selected="false" className="picker-row" onClick={() => onChange(p)}>
                <span className="picker-name">{p.fullName}{age !== '' && Number(age) < 18 && <span className="chip minor" style={{ marginLeft: 6 }}>Minor</span>}</span>
                <span className="muted small">{age !== '' ? `${age} yrs` : 'Age not set'}{p.phone ? ` · ${p.phone}` : p.guardianName ? ` · guardian ${p.guardianName}` : ''}</span>
              </button>
            );
          })}
        </div>
      )}
      {term.length < 2 && <p className="muted small" style={{ marginTop: 6 }}>Type at least 2 letters. New patient? <Link to="/staff/patients" state={{ register: true }}>Register them first</Link>.</p>}
    </div>
  );
}
