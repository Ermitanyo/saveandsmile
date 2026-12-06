import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import { fmtDateTimeFromIso, peso } from '../lib/format.js';
import { Alert, ConfirmDialog, Field, Modal } from './ui.jsx';

// Statuses where the booking fee can still be paid, recorded or waived.
const OPEN = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress', 'completed'];

// Small label showing the booking-fee state of an appointment (from appointment.fee, set by the server).
export function FeeChip({ appointment }) {
  const fee = appointment.fee;
  if (!fee) return null;
  if (fee.refundDue) return <span className="chip alert-chip">Refund due</span>;
  if (fee.status === 'paid') return <span className="chip ok">{fee.method === 'waived' ? 'Fee waived' : `Fee paid${fee.amount ? ` · ${peso(fee.amount)}` : ''}`}</span>;
  if (fee.status === 'refunded') return <span className="chip muted-chip">Fee refunded</span>;
  if (fee.canPayOnline) return <span className="chip minor">Awaiting payment · until {fmtDateTimeFromIso(fee.holdExpiresAt).split(', ').pop()}</span>;
  return null;
}

// Pay (patient), record / waive / refund (clinic). Every rule is checked again by the server.
export default function FeeActions({ appointment, onChanged, notify }) {
  const { user, can } = useAuth();
  const fee = appointment.fee || {};
  const [dialog, setDialog] = useState(null); // 'record' | 'waive' | 'refund'
  const [form, setForm] = useState({ method: 'cash', amount: '', reference: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setDialog(null); setError(''); setForm({ method: 'cash', amount: '', reference: '', reason: '' }); };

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

  // Asks our server, which asks Xendit, whether the payment went through.
  // quiet = automatic check (no "not received yet" message).
  const checkPaid = async (quiet = false) => {
    if (!quiet) { setBusy(true); setError(''); }
    try {
      const res = await api.post(`/payments/${fee.paymentId}/refresh`);
      if (res.data.paymentStatus === 'paid') {
        notify?.('Payment received. Your appointment is confirmed.');
        onChanged();
      } else if (!quiet) {
        setError('We have not received the payment yet. If you just paid, wait a minute and check again.');
      }
    } catch (e) {
      if (!quiet) setError(e.message);
    } finally {
      if (!quiet) setBusy(false);
    }
  };

  // When the patient comes back to this tab after paying, check automatically.
  const waitingForPayment = user.role === 'patient' && fee.canPayOnline && fee.paymentId;
  useEffect(() => {
    if (!waitingForPayment) return undefined;
    const onFocus = () => checkPaid(true);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [waitingForPayment, fee.paymentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const settled = fee.status === 'paid' || fee.status === 'refunded';
  const open = OPEN.includes(appointment.status);
  const showPay = user.role === 'patient' && fee.canPayOnline;
  const showRecord = can('payments.record') && open && !settled;
  const showWaive = can('payments.waive') && open && !settled;
  const showRefund = can('payments.waive') && fee.refundDue;
  if (!showPay && !showRecord && !showWaive && !showRefund) return null;

  return (
    <>
      <div className="actions">
        {showPay && <button type="button" className="btn small" onClick={payNow} disabled={busy}>{busy ? 'Please wait…' : 'Pay booking fee'}</button>}
      {showPay && fee.paymentId && <button type="button" className="btn small secondary" onClick={() => checkPaid()} disabled={busy}>I have paid</button>}
        {showRecord && <button type="button" className="btn small secondary" onClick={() => setDialog('record')}>Record payment</button>}
        {showWaive && <button type="button" className="btn small ghost" onClick={() => setDialog('waive')}>Waive fee</button>}
        {showRefund && <button type="button" className="btn small danger-soft" onClick={() => setDialog('refund')}>Refund fee</button>}
      </div>
      {!dialog && error && <Alert>{error}</Alert>}

      {dialog === 'record' && (
        <Modal title="Record booking fee payment" onClose={close}>
          <p className="muted">{appointment.patientName} · {appointment.service?.name}</p>
          <div className="form-grid">
            <Field id={`pm-${appointment.id}`} label="Paid by">
              <select id={`pm-${appointment.id}`} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="gcash">GCash (sent to the clinic)</option>
                <option value="bank">Bank transfer</option>
              </select>
            </Field>
            <Field id={`pa-${appointment.id}`} label="Amount (₱)" hint="Leave empty for the standard booking fee.">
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

      {dialog === 'waive' && (
        <Modal title="Waive the booking fee?" onClose={close}>
          <p className="muted">The patient will not need to pay the booking fee for this appointment.</p>
          <Field id={`wr-${appointment.id}`} label="Reason">
            <input id={`wr-${appointment.id}`} type="text" maxLength={255} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
          <Alert>{error}</Alert>
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close} disabled={busy}>Cancel</button>
            <button type="button" className="btn" disabled={busy || !form.reason.trim()}
              onClick={() => run(() => api.post(`/payments/appointment/${appointment.id}/waive`, { reason: form.reason }), 'Booking fee waived')}>
              {busy ? 'Saving…' : 'Waive fee'}
            </button>
          </div>
        </Modal>
      )}

      {dialog === 'refund' && (
        <ConfirmDialog
          title="Refund the booking fee?"
          message={fee.method === 'online'
            ? `${peso(fee.amount)} will be returned to the patient through Xendit (to the card or e-wallet they used).`
            : `Record that the clinic returned ${peso(fee.amount)} to the patient (${fee.method}).`}
          confirmLabel="Yes, refund" danger busy={busy} onCancel={close}
          onConfirm={() => run(() => api.post(`/payments/${fee.paymentId}/refund`, {}), 'Refund done')}
        >
          <Alert>{error}</Alert>
        </ConfirmDialog>
      )}
    </>
  );
}
