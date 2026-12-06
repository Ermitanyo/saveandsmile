import { useState } from 'react';
import { api } from '../../services/api.js';
import { fmtDate, fmtTime } from '../../lib/format.js';
import { LEAVE_TYPE_LABELS, leavePart } from '../../lib/calendar.js';
import { Alert, ConfirmDialog, Empty, Field, Modal } from '../ui.jsx';

const STATUS_CHIP = { pending: 'minor', approved: 'ok', rejected: 'alert-chip', cancelled: 'muted-chip' };
const STATUS_TEXT = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Not approved', cancelled: 'Withdrawn' };

const when = (l) => (l.startDate === l.endDate ? fmtDate(l.startDate) : `${fmtDate(l.startDate, { month: 'short', day: 'numeric' })} – ${fmtDate(l.endDate)}`);

// A list of leave requests. canReview: the lead doctor's Approve / Reject buttons.
// canWithdraw(l): show "Withdraw" for this row.
export default function LeaveList({ items, showDoctor, canReview, canWithdraw, onChanged, notify, empty = 'No leave requests.' }) {
  const [reviewing, setReviewing] = useState(null); // { leave, decision }
  const [withdrawing, setWithdrawing] = useState(null);
  const [note, setNote] = useState('');
  const [affected, setAffected] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setReviewing(null); setWithdrawing(null); setNote(''); setError(''); };

  const run = async (fn) => {
    setBusy(true); setError('');
    try { const res = await fn(); notify(res.message); close(); onChanged(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const loadAffected = async (l) => {
    try { const res = await api.get(`/leave/${l.id}/affected`); setAffected((a) => ({ ...a, [l.id]: res.data })); } catch (e) { /* ignore */ }
  };

  if (!items || items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <>
      <div className="leave-list">
        {items.map((l) => (
          <div key={l.id} className="leave-row">
            <div>
              <strong>{showDoctor ? `${l.doctorName} · ` : ''}{when(l)}</strong>
              <span className={`chip ${STATUS_CHIP[l.status]}`} style={{ marginLeft: 8 }}>{STATUS_TEXT[l.status]}</span>
              <div className="muted small">
                {LEAVE_TYPE_LABELS[l.leaveType]} · {leavePart(l, fmtTime)}{l.reason ? ` · “${l.reason}”` : ''}
                {l.reviewNote ? ` · Lead doctor: ${l.reviewNote}` : ''}
              </div>
              {canReview && l.status === 'pending' && (
                affected[l.id]
                  ? <div className="small">{affected[l.id].length === 0 ? 'No appointments in this time.' : `${affected[l.id].length} appointment(s) in this time will need to be moved.`}</div>
                  : <button type="button" className="text-btn small" onClick={() => loadAffected(l)}>Check affected appointments</button>
              )}
            </div>
            <div className="row">
              {canReview && l.status === 'pending' && (
                <>
                  <button type="button" className="btn small" onClick={() => setReviewing({ leave: l, decision: 'approved' })}>Approve</button>
                  <button type="button" className="btn small danger-soft" onClick={() => setReviewing({ leave: l, decision: 'rejected' })}>Reject</button>
                </>
              )}
              {canWithdraw && canWithdraw(l) && <button type="button" className="btn small ghost" onClick={() => setWithdrawing(l)}>Withdraw</button>}
            </div>
          </div>
        ))}
      </div>

      {reviewing && (
        <Modal title={reviewing.decision === 'approved' ? 'Approve leave?' : 'Reject leave?'} onClose={close}>
          <p>{reviewing.leave.doctorName}: {when(reviewing.leave)} ({leavePart(reviewing.leave, fmtTime)}).</p>
          {reviewing.decision === 'approved' && <p className="muted small">Patients will no longer be able to book this doctor at these times.</p>}
          <Field id="lv-note" label={reviewing.decision === 'rejected' ? 'Reason (required, shown to the doctor)' : 'Note (optional)'}>
            <input id="lv-note" type="text" maxLength={255} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Go back</button>
            <button type="button" className={`btn${reviewing.decision === 'rejected' ? ' danger' : ''}`} disabled={busy || (reviewing.decision === 'rejected' && !note.trim())}
              onClick={() => run(() => api.patch(`/leave/${reviewing.leave.id}/review`, { decision: reviewing.decision, note: note || undefined }))}>
              {reviewing.decision === 'approved' ? 'Approve' : 'Reject'}
            </button>
          </div>
        </Modal>
      )}
      {withdrawing && (
        <ConfirmDialog title="Withdraw this leave?" message={`${when(withdrawing)}: patients will be able to book these times again.`}
          confirmLabel="Yes, withdraw" busy={busy} onCancel={close} onConfirm={() => run(() => api.patch(`/leave/${withdrawing.id}/cancel`))}>
          <Alert>{error}</Alert>
        </ConfirmDialog>
      )}
    </>
  );
}
