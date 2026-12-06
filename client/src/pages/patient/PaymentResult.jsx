import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../services/api.js';
import { fmtDate, fmtTime, peso } from '../../lib/format.js';
import { Alert, Spinner } from '../../components/ui.jsx';

// Xendit sends the patient back here (deployed app only: Xendit needs an https address) after the payment page:
//   /payment/success?payment=12   or   /payment/cancelled?payment=12
// We ask our server, which asks Xendit, so this works even before the webhook arrives.
export default function PaymentResult({ cancelled = false }) {
  const [params] = useSearchParams();
  const paymentId = params.get('payment');
  const [state, setState] = useState({ loading: true, data: null, error: '' });

  useEffect(() => {
    if (!paymentId) { setState({ loading: false, data: null, error: 'This page needs a payment number.' }); return undefined; }
    let tries = 0;
    let timer;
    const check = async () => {
      try {
        const res = await api.post(`/payments/${encodeURIComponent(paymentId)}/refresh`);
        // A payment can take a few seconds to show as paid: check again up to 5 times.
        if (!cancelled && res.data.paymentStatus === 'pending' && tries < 5) { tries += 1; timer = setTimeout(check, 3000); }
        setState({ loading: false, data: res.data, error: '' });
      } catch (e) {
        setState({ loading: false, data: null, error: e.message });
      }
    };
    check();
    return () => clearTimeout(timer);
  }, [paymentId, cancelled]);

  const d = state.data;
  const paid = d && d.paymentStatus === 'paid';
  return (
    <main className="container page form-page">
      <div className="card stack" style={{ textAlign: 'center' }}>
        {state.loading && <Spinner label="Checking your payment…" />}
        <Alert>{state.error}</Alert>
        {d && paid && (
          <>
            <div className="done-mark" aria-hidden="true">✓</div>
            <h1>Payment received</h1>
            <p className="muted">{peso(d.amount)} deposit for {d.service} on {fmtDate(d.date)} at {fmtTime(d.startTime)}.
              {d.appointmentStatus === 'confirmed' ? ' Your appointment is confirmed. The deposit is deducted from your treatment bill.' : ''}</p>
            {d.appointmentStatus === 'expired' && <Alert type="warn">Your payment arrived after the booking time ran out. The clinic will refund you or help you rebook.</Alert>}
          </>
        )}
        {d && !paid && (
          <>
            <h1>{cancelled ? 'Payment not completed' : 'Waiting for the payment'}</h1>
            <p className="muted">
              {cancelled
                ? 'No money was taken. Your time is still on hold for a few minutes: press “Continue payment” in My appointments.'
                : 'We have not received the payment yet. If you paid, it can take a minute to show. You can check again from My appointments.'}
            </p>
          </>
        )}
        <div className="row" style={{ justifyContent: 'center' }}><Link className="btn" to="/dashboard">Go to My appointments</Link></div>
      </div>
    </main>
  );
}
