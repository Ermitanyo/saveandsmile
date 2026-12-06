import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import { fmtDateTimeFromIso, peso } from '../lib/format.js';
import { Alert, Field, Modal } from './ui.jsx';
import { WAIVER_REASONS } from '../lib/policy.js';

// Statuses where the deposit can still be paid, recorded or waived.
const OPEN = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress', 'completed'];

// Small label showing the deposit state of an appointment (from appointment.fee, set by the server).
export function FeeChip({ appointment }) {
  const fee = appointment.fee;
  if (!fee) return null;
  if (fee.refundDue) return <span className="chip alert-chip">Refund due</span>;
  if (fee.status === 'paid') {
    if (fee.method === 'waived') return <span className="chip ok">Deposit waived</span>;
    const active = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress', 'completed'].includes(appointment.status);
    return <span className="chip ok">Deposit paid{fee.amount ? ` · ${peso(fee.amount)}` : ''}{active ? ' · deducted from bill' : ''}</span>;
  }
  if (fee.status === 'refunded') return <span className="chip muted-chip">Deposit refunded</span>;
  if (fee.canPayOnline) return <span className="chip minor">Awaiting payment · until {fmtDateTimeFromIso(fee.holdExpiresAt).split(', ').pop()}</span>;
  return null;
}

// Pay (patient), record / waive / refund (clinic). Every rule is checked again by the server.
export default function FeeActions({ appointment, onChanged, notify }) {
  const { user, can } = useAuth();
  const fee = appointment.fee || {};
  const [dialog, setDialog] = useState(null); // 'record' | 'waive' | 'refund'
  const [form, setForm] = useState({ method: 'cash', amount: '', reference: '', reasonCategory: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setDialog(null); setError(''); setForm({ method: 'cash', amount: '', reference: '', reasonCategory: '', notes: '' }); };

  const run = async (fn, message) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      notify?.(message);
      close();
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Patient: open Xendit's payment page.
  // On an https address (deployed app, or "npm run dev:https") Xendit sends the patient back to
  // /payment/success by itself, so we open it in this tab. On plain http (localhost) Xendit cannot
  // send them back, so it opens in a new tab and this page checks the payment when they return.
  const returnsByItself = window.location.protocol === 'https:';
  const payNow = async () => {
    const tab = returnsByItself ? null : window.open('', '_blank'); // opened now: browsers block late pop-ups
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/payments/appointment/${appointment.id}/checkout`);
      if (tab) tab.location.href = res.data.checkoutUrl;
      else window.location.assign(res.data.checkoutUrl);
    } catch (e) {
      if (tab) tab.close();
      setError(e.message);
      setBusy(false);
    }
    if (tab) setBusy(false);
  };

  // Quietly asks our server (which asks Xendit) whether the payment went through.
  const checkPaid = async () => {
    try {
      const res = await api.post(`/payments/${fee.paymentId}/refresh`);
      if (res.data.paymentStatus === 'paid') {
        notify?.('Payment received. Your appointment is confirmed.');
        onChanged();
      }
    } catch (e) {
      // ignore: the next check (or the Xendit webhook) will catch up
    }
  };

  // When the patient comes back to this tab after paying, check automatically.
  const waitingForPayment = user.role === 'patient' && fee.canPayOnline && fee.paymentId;
  useEffect(() => {
    if (!waitingForPayment) return undefined;
    const onFocus = () => checkPaid();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [waitingForPayment, fee.paymentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const settled = fee.status === 'paid' || fee.status === 'refunded';
  const open = OPEN.includes(appointment.status);
  const showPay = user.role === 'patient' && fee.canPayOnline;
  const showRecord = can('payments.record') && open && !settled;
  // Waivers and refunds: only the doctor this appointment is booked with (appointment.canWaive).
  const showWaive = appointment.canWaive && open && !settled;
  const showRefund = appointment.canWaive && fee.status === 'paid' && fee.method !== 'waived'
    && (fee.refundDue || ['cancelled', 'no_show'].includes(appointment.status));
  if (!showPay && !showRecord && !showWaive && !showRefund) return null;
  const needsReason = dialog === 'waive' || (dialog === 'refund' && !fee.refundDue);

  return (
    <>
      <div className="actions">
        {showPay && <button type="button" className="btn small" onClick={payNow} disabled={busy}>{busy ? 'Please wait…' : 'Continue payment'}</button>}
        {showRecord && <button type="button" className="btn small secondary" onClick={() => setDialog('record')}>Record deposit</button>}
        {showWaive && <button type="button" className="btn small ghost" onClick={() => setDialog('waive')}>Waive deposit</button>}
        {showRefund && (
          <button type="button" className="btn small danger-soft" onClick={() => setDialog('refund')}>
            {fee.refundDue ? 'Refund deposit' : 'Refund (exception)'}
          </button>
        )}
      </div>
      {!dialog && error && <Alert>{error}</Alert>}

      {dialog === 'record' && (
        <Modal title="Record deposit payment" onClose={close}>
          <p className="muted">{appointment.patientName} · {appointment.service?.name}</p>
          <div className="form-grid">
            <Field id={`pm-${appointment.id}`} label="Paid by">
              <select id={`pm-${appointment.id}`} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="gcash">GCash (sent to the clinic)</option>
                <option value="bank">Bank transfer</option>
              </select>
            </Field>
            <Field id={`pa-${appointment.id}`} label="Amount (₱)" hint="Leave empty for the standard deposit.">
              <input id={`pa-${appointment.id}`} type="number" min="1" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
          </div>
          <Field id={`pr-${appointment.id}`} label="Receipt or reference number (optional)">
            <input id={`pr-${appointment.id}`} type="text" maxLength={80} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </Field>
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Cancel</button>
            <button type="button" className="btn" disabled={busy}
              onClick={() => run(() => api.post(`/payments/appointment/${appointment.id}/manual`, {
                method: form.method, amount: form.amount === '' ? undefined : Number(form.amount), reference: form.reference || undefined,
              }), 'Payment recorded')}>
              {busy ? 'Saving…' : 'Record payment'}
            </button>
          </div>
        </Modal>
      )}

      {(dialog === 'waive' || dialog === 'refund') && (
        <Modal title={dialog === 'waive' ? 'Waive the deposit?' : 'Refund the deposit?'} onClose={close}>
          <p className="muted">
            {dialog === 'waive' && 'The patient will not need to pay the deposit for this appointment.'}
            {dialog === 'refund' && (fee.method === 'online'
              ? `${peso(fee.amount)} will be returned through Xendit (to the card or e-wallet the patient used).`
              : `Record that the clinic returned ${peso(fee.amount)} to the patient (${fee.method}).`)}
            {dialog === 'refund' && (fee.refundDue
              ? ' This refund is due (the clinic cancelled, or the payment came after the hold ended).'
              : ' This is an exception to the rules: choose the reason.')}
          </p>
          {needsReason && (
            <Field id={`wc-${appointment.id}`} label="Reason">
              <select id={`wc-${appointment.id}`} value={form.reasonCategory} onChange={(e) => setForm({ ...form, reasonCategory: e.target.value })}>
                <option value="">Choose a reason…</option>
                {Object.entries(WAIVER_REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </Field>
          )}
          <Field id={`wn-${appointment.id}`} label={form.reasonCategory === 'other' ? 'Note (required)' : 'Note (optional)'}>
            <input id={`wn-${appointment.id}`} type="text" maxLength={255} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Go back</button>
            <button type="button" className={`btn${dialog === 'refund' ? ' danger' : ''}`}
              disabled={busy || (needsReason && !form.reasonCategory) || (form.reasonCategory === 'other' && !form.notes.trim())}
              onClick={() => run(
                () => (dialog === 'waive'
                  ? api.post(`/payments/appointment/${appointment.id}/waive`, { reasonCategory: form.reasonCategory, notes: form.notes || undefined })
                  : api.post(`/payments/${fee.paymentId}/refund`, { reasonCategory: form.reasonCategory || undefined, notes: form.notes || undefined })),
                dialog === 'waive' ? 'Deposit waived' : 'Refund done',
              )}>
              {busy ? 'Saving…' : dialog === 'waive' ? 'Waive deposit' : 'Yes, refund'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
