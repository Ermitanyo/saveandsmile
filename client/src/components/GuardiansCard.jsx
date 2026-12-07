import { useState } from 'react';
import { api } from '../services/api.js';
import { fmtDateTimeFromIso } from '../lib/format.js';
import { Alert, ConfirmDialog, Field, Modal } from './ui.jsx';

const RELATIONSHIPS = ['mother', 'father', 'legal guardian', 'grandparent', 'sibling', 'other relative'];

// Guardian accounts linked to a patient record. Staff and doctors verify a guardian after seeing
// an ID or birth certificate, and can re-enable booking after the patient turns 18 (with consent).
export default function GuardiansCard({ patientId, guardians, isMinor, onChanged, notify }) {
  const [verifying, setVerifying] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [linking, setLinking] = useState(false);
  const [link, setLink] = useState({ email: '', relationship: 'mother' });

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
        <h2>Guardians</h2>
        <button type="button" className="btn secondary small" onClick={() => { setError(''); setLinking(true); }}>+ Link a parent&apos;s account</button>
      </div>
      {guardians.length === 0 && <p className="muted">No guardian accounts linked.</p>}
      <Alert>{error}</Alert>
      {guardians.map((g) => (
        <div key={g.id} className="list-row">
          <div className="appt-main">
            <div className="appt-title">{g.account?.name}</div>
            <div className="appt-meta">{g.relationship} · {g.account?.phone} · {g.account?.email}</div>
            <div style={{ marginTop: 6 }}>
              {g.verified
                ? <span className="chip ok">Verified {g.verifiedBy ? `by ${g.verifiedBy}` : ''} {fmtDateTimeFromIso(g.verifiedAt)}</span>
                : <span className="chip alert-chip">Not verified · check ID or birth certificate</span>}
              {!g.active && <span className="chip muted-chip">Link disabled</span>}
              {!isMinor && g.adultConsentAt && <span className="chip info">Adult patient consented</span>}
            </div>
          </div>
          <div className="actions">
            {!g.verified && <button type="button" className="btn small" onClick={() => setVerifying(g)}>Verify</button>}
            {!isMinor && !g.adultConsentAt && g.active && (
              <button type="button" className="btn secondary small" disabled={busy}
                onClick={() => call(() => api.patch(`/patients/${patientId}/guardians/${g.id}`, { adultConsent: true }), 'Guardian can book again')}>
                Re-enable (patient consented)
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
        <Modal title="Link a parent's or guardian's account" onClose={() => setLinking(false)}>
          <p className="muted small">The parent must already have an online account. Link them only after seeing their ID and the patient&apos;s birth certificate (or a parent&apos;s authorization letter). The link is saved as verified.</p>
          <div className="stack">
            <Field id="gl-email" label="Their account email">
              <input id="gl-email" type="email" value={link.email} onChange={(e) => setLink({ ...link, email: e.target.value })} />
            </Field>
            <Field id="gl-rel" label="They are the patient's…">
              <select id="gl-rel" value={link.relationship} onChange={(e) => setLink({ ...link, relationship: e.target.value })}>
                {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}
              </select>
            </Field>
            <Alert>{error}</Alert>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={() => setLinking(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn" disabled={busy || !link.email.trim()}
              onClick={() => call(async () => { await api.post(`/patients/${patientId}/guardians`, link); setLinking(false); setLink({ email: '', relationship: 'mother' }); }, 'Account linked')}>
              {busy ? 'Linking…' : 'Link account'}
            </button>
          </div>
        </Modal>
      )}
      {verifying && (
        <ConfirmDialog title="Verify guardian?" confirmLabel="Yes, verified" busy={busy}
          message={`Confirm you have seen a document showing ${verifying.account?.name} is the ${verifying.relationship} or legal guardian.`}
          onCancel={() => setVerifying(null)}
          onConfirm={() => call(() => api.post(`/patients/${patientId}/guardians/${verifying.id}/verify`, { note: note || undefined }), 'Guardian verified')}>
          <Field id="gv-note" label="Document seen (optional)" hint="e.g. PSA birth certificate, parent's ID. Do not type ID numbers.">
            <input id="gv-note" type="text" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </ConfirmDialog>
      )}
    </section>
  );
}
