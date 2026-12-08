import { useState } from 'react';
import { api } from '../services/api.js';
import { fmtDateTimeFromIso } from '../lib/format.js';
import { Alert, ConfirmDialog, Field, Modal } from './ui.jsx';
import { ADULT_RELATIONSHIPS, CHILD_RELATIONSHIPS } from '../lib/family.js';

// Accounts that may book for a patient record: a child's parents or guardians, or an adult's
// relatives. Staff and doctors verify a link after seeing an ID and a birth certificate (child) or
// hearing the adult patient agree, and can re-enable booking after a child turns 18 (with consent).
export default function GuardiansCard({ patientId, guardians, isMinor, onChanged, notify }) {
  const relationships = isMinor ? CHILD_RELATIONSHIPS : ADULT_RELATIONSHIPS;
  const [verifying, setVerifying] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [linking, setLinking] = useState(false);
  const [link, setLink] = useState({ email: '', relationship: relationships[0][0] });

  const call = async (fn, msg) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      notify(msg);
      setVerifying(null);
      setNote('');
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="card-title">
        <h2>{isMinor ? 'Guardians' : 'Family who can book'}</h2>
        <button type="button" className="btn secondary small" onClick={() => { setError(''); setLinking(true); }}>
          {isMinor ? '+ Link a parent’s account' : '+ Link a relative’s account'}
        </button>
      </div>
      {guardians.length === 0 && <p className="muted">{isMinor ? 'No guardian accounts linked.' : 'Nobody else can book for this patient.'}</p>}
      <Alert>{error}</Alert>
      {guardians.map((g) => (
        <div key={g.id} className="list-row">
          <div className="appt-main">
            <div className="appt-title">{g.account?.name}</div>
            <div className="appt-meta">{g.relationship} · {g.account?.phone} · {g.account?.email}</div>
            <div style={{ marginTop: 6 }}>
              {g.verified
                ? <span className="chip ok">Verified {g.verifiedBy ? `by ${g.verifiedBy}` : ''} {fmtDateTimeFromIso(g.verifiedAt)}</span>
                : <span className="chip alert-chip">{isMinor ? 'Not verified · check ID or birth certificate' : 'Not verified · check ID and the patient’s consent'}</span>}
              {!g.active && <span className="chip muted-chip">Link disabled</span>}
              {!isMinor && g.adultConsentAt && <span className="chip info">Patient consented</span>}
            </div>
          </div>
          <div className="actions">
            {!g.verified && <button type="button" className="btn small" onClick={() => setVerifying(g)}>Verify</button>}
            {!isMinor && !g.adultConsentAt && g.active && (
              <button type="button" className="btn secondary small" disabled={busy}
                onClick={() => call(() => api.patch(`/patients/${patientId}/guardians/${g.id}`, { adultConsent: true }), 'They can book for this patient')}>
                Patient consented
              </button>
            )}
            <button type="button" className="btn secondary small" disabled={busy}
              onClick={() => call(() => api.patch(`/patients/${patientId}/guardians/${g.id}`, { active: !g.active }), g.active ? 'Link disabled' : 'Link enabled')}>
              {g.active ? 'Disable link' : 'Enable link'}
            </button>
          </div>
        </div>
      ))}
      {linking && (
        <Modal title={isMinor ? 'Link a parent’s or guardian’s account' : 'Link a relative’s account'} onClose={() => setLinking(false)}>
          <p className="muted small">
            {isMinor
              ? 'The parent must already have an online account. Link them only after seeing their ID and the patient’s birth certificate (or a parent’s authorization letter). The link is saved as verified.'
              : 'The relative must already have an online account. Link them only after seeing their ID and hearing the patient agree (or seeing an authorization letter or guardianship papers). The link is saved as verified. If the patient cannot book for themselves, also tick “Dependent adult” on this record.'}
            {' '}The family can also do this themselves with an invite code from My family.
          </p>
          <div className="stack">
            <Field id="gl-email" label="Their account email">
              <input id="gl-email" type="email" value={link.email} onChange={(e) => setLink({ ...link, email: e.target.value })} />
            </Field>
            <Field id="gl-rel" label="They are the patient's…">
              <select id="gl-rel" value={link.relationship} onChange={(e) => setLink({ ...link, relationship: e.target.value })}>
                {relationships.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Alert>{error}</Alert>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={() => setLinking(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn" disabled={busy || !link.email.trim()}
              onClick={() => call(async () => { await api.post(`/patients/${patientId}/guardians`, link); setLinking(false); setLink({ email: '', relationship: relationships[0][0] }); }, 'Account linked')}>
              {busy ? 'Linking…' : 'Link account'}
            </button>
          </div>
        </Modal>
      )}
      {verifying && (
        <ConfirmDialog title={isMinor ? 'Verify guardian?' : 'Verify relative?'} confirmLabel="Yes, verified" busy={busy}
          message={isMinor
            ? `Confirm you have seen a document showing ${verifying.account?.name} is the ${verifying.relationship} or legal guardian.`
            : `Confirm you have seen ${verifying.account?.name}'s ID and the patient agrees they may book for them (or you saw an authorization letter or guardianship papers).`}
          onCancel={() => setVerifying(null)}
          onConfirm={() => call(() => api.post(`/patients/${patientId}/guardians/${verifying.id}/verify`, { note: note || undefined }), 'Verified')}>
          <Field id="gv-note" label="What you checked (optional)"
            hint={isMinor ? "e.g. PSA birth certificate, parent's ID. Do not type ID numbers." : "e.g. Patient agreed in person, relative's ID. Do not type ID numbers."}>
            <input id="gv-note" type="text" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </ConfirmDialog>
      )}
    </section>
  );
}
