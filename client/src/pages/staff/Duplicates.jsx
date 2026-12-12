import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../hooks/useToast.js';
import { ageFrom, fmtDate } from '../../lib/format.js';
import { Alert, ConfirmDialog, Empty, Spinner, Toast } from '../../components/ui.jsx';

// One person, one record. Lists records that may be the same person (for example a walk-in patient
// who later signed up online) so the front desk can merge them after checking the person's ID.

// Which record to keep by default: the one with more visits (its history), else the one with an account.
const defaultKeep = (p) => {
  if (p.a.visits !== p.b.visits) return p.a.visits > p.b.visits ? p.a : p.b;
  return p.b.hasAccount && !p.a.hasAccount ? p.b : p.a;
};
// Which login to keep when both have one: the newest (the one the patient uses now).
const newestAccount = (a, b) => (new Date(a.account.createdAt) >= new Date(b.account.createdAt) ? a.account : b.account);

function Side({ r, keep }) {
  const age = ageFrom(r.birthDate);
  return (
    <div className="dup-side">
      <div className="appt-title"><Link to={`/staff/patients/${r.id}`}>{r.fullName}</Link></div>
      <div className="appt-meta">
        {r.birthDate ? `${fmtDate(r.birthDate, { month: 'short', day: 'numeric', year: 'numeric' })} (${age})` : 'No birth date'} · {r.phone || 'No phone'}
      </div>
      <div style={{ marginTop: 6 }}>
        <span className={`chip ${r.hasAccount ? 'ok' : 'muted-chip'}`}>{r.account ? r.account.email : 'No account'}</span>
        <span className="chip info">{r.visits} visit{r.visits === 1 ? '' : 's'}</span>
        {keep && <span className="chip minor">Will be kept</span>}
      </div>
      <div className="muted small">Record #{r.id}, created {fmtDate(String(r.createdAt).slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}</div>
    </div>
  );
}

export default function Duplicates() {
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/patients/duplicates')).data, []);
  const [merging, setMerging] = useState(null); // { keep, remove, keepAccountId? }
  const [busy, setBusy] = useState(false);
  const [mergeError, setMergeError] = useState('');
  const [toast, notify] = useToast();

  const merge = async () => {
    setBusy(true);
    setMergeError('');
    try {
      const res = await api.post(`/patients/${merging.keep.id}/merge`, { otherId: merging.remove.id, keepAccountId: merging.keepAccountId });
      setMerging(null);
      notify(res.message);
      reload();
    } catch (err) {
      setMergeError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div>
          <h1>Possible duplicates</h1>
          <p>Records that may belong to the same person, for example a walk-in patient who later signed up online. Check the person&apos;s ID, then merge.</p>
        </div>
        <Link className="btn secondary" to="/staff/patients">Back to patients</Link>
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && data.length === 0 && <div className="card"><Empty>No possible duplicates found.</Empty></div>}
      {data && data.map((p) => {
        const keep = defaultKeep(p);
        const remove = keep === p.a ? p.b : p.a;
        const start = (k, r) => {
          setMergeError('');
          setMerging({ keep: k, remove: r, both: p.bothHaveAccounts, keepAccountId: p.bothHaveAccounts ? newestAccount(k, r).id : undefined });
        };
        return (
          <section key={`${p.a.id}-${p.b.id}`} className="card stack">
            <div className="muted small">{p.reason}{p.bothHaveAccounts ? '. Both have an online account: the patient probably lost access to one and made another.' : ''}</div>
            <div className="dup-pair">
              <Side r={p.a} keep={keep === p.a} />
              <Side r={p.b} keep={keep === p.b} />
            </div>
            <div className="row">
              <button type="button" className="btn small" onClick={() => start(keep, remove)}>Merge</button>
              <button type="button" className="btn small secondary" onClick={() => start(remove, keep)}>Merge, keep the other record</button>
            </div>
          </section>
        );
      })}
      {merging && (
        <ConfirmDialog title="Merge these records?" confirmLabel="Merge records" danger busy={busy}
          message={`Keep ${merging.keep.fullName} (#${merging.keep.id}) and move everything from #${merging.remove.id} onto it: visits, wait list, family links${merging.remove.hasAccount && !merging.both ? ', and the online account' : ''}. Answers missing on the kept form are copied over. Record #${merging.remove.id} is then deleted. This cannot be undone.`}
          onCancel={() => setMerging(null)} onConfirm={merge} disabled={merging.both && !merging.keepAccountId}>
          {merging.both && (
            <fieldset className="stack" style={{ border: 0, padding: 0 }}>
              <legend className="h-small">Which account will the patient keep using?</legend>
              {[merging.keep.account, merging.remove.account].map((acc) => (
                <label key={acc.id} className="check">
                  <input type="radio" name="keep-account" checked={merging.keepAccountId === acc.id}
                    onChange={() => setMerging({ ...merging, keepAccountId: acc.id })} />
                  {acc.email} <span className="muted small">(made {fmtDate(String(acc.createdAt).slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })})</span>
                </label>
              ))}
              <p className="muted small">The other account is switched off (it can no longer sign in), and the children or relatives it booked for move to the kept account.</p>
            </fieldset>
          )}
          <p className="small"><strong>Only merge after checking the person&apos;s ID</strong> (name and birth date) at the front desk.</p>
          <Alert>{mergeError}</Alert>
        </ConfirmDialog>
      )}
      <Toast toast={toast} />
    </main>
  );
}
