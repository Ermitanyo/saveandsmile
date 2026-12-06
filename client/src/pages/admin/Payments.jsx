import { useState } from 'react';
import AdminTabs from '../../components/AdminTabs.jsx';
import { api, qs } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fmtDate, fmtDateTimeFromIso, peso, todayManila } from '../../lib/format.js';
import { Alert, Empty, Spinner } from '../../components/ui.jsx';

const METHOD_LABELS = { online: 'Online (Xendit)', cash: 'Cash', gcash: 'GCash (manual)', bank: 'Bank transfer', waived: 'Waived' };
const STATUS_CLASS = { paid: 'confirmed', refunded: 'cancelled', waived: 'completed' };
const STATUS_LABEL = { paid: 'Paid', refunded: 'Refunded', waived: 'Waived' };

// Booking-fee report for the lead doctor: totals for a date range and every payment in it.
export default function Payments() {
  const firstOfMonth = `${todayManila().slice(0, 7)}-01`;
  const [range, setRange] = useState({ from: firstOfMonth, to: todayManila() });
  const [applied, setApplied] = useState(range);
  const { data, loading, error } = useAsync(async () => (await api.get(`/payments${qs(applied)}`)).data, [applied]);

  return (
    <main className="container page stack">
      <AdminTabs />
      <div className="page-header">
        <div><h1>Payments</h1><p>Booking fees collected online and at the front desk.</p></div>
      </div>

      <form className="card filter-card" onSubmit={(e) => { e.preventDefault(); setApplied(range); }}>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="pay-from">From</label><input id="pay-from" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></div>
          <div className="field"><label htmlFor="pay-to">To</label><input id="pay-to" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></div>
          <div className="field"><button className="btn" type="submit">Show</button></div>
        </div>
      </form>

      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <>
          <div className="grid cols-4">
            <div className="card stat accent"><div className="num">{peso(data.totals.collected)}</div><div className="label">Collected</div></div>
            <div className="card stat"><div className="num">{peso(data.totals.byMethod.online || 0)}</div><div className="label">Online (Xendit)</div></div>
            <div className="card stat"><div className="num">{peso((data.totals.byMethod.cash || 0) + (data.totals.byMethod.gcash || 0) + (data.totals.byMethod.bank || 0))}</div><div className="label">Front desk</div></div>
            <div className="card stat"><div className="num">{peso(data.totals.refunded)}</div><div className="label">Refunded</div></div>
          </div>
          {data.payments.length === 0 ? <div className="card"><Empty>No payments in this period.</Empty></div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Patient</th><th>Appointment</th><th>Method</th><th>Amount</th><th>Status</th><th>Recorded</th></tr></thead>
                <tbody>
                  {data.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="cell-title">{p.patientName}<div className="muted small">{p.service}</div></td>
                      <td data-label="Appointment">{p.appointmentDate ? fmtDate(p.appointmentDate) : '—'}</td>
                      <td data-label="Method">{METHOD_LABELS[p.method] || p.method}{p.reference && <div className="muted small">Ref. {p.reference}</div>}</td>
                      <td data-label="Amount">{peso(p.amount)}</td>
                      <td data-label="Status"><span className={`status ${STATUS_CLASS[p.status] || ''}`}>{STATUS_LABEL[p.status] || p.status}</span></td>
                      <td data-label="Recorded">{fmtDateTimeFromIso(p.paidAt || p.createdAt)}<div className="muted small">{p.recordedBy || (p.method === 'online' ? 'Xendit' : '')}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
