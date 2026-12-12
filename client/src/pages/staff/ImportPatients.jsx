import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api.js';
import { fmtDate } from '../../lib/format.js';
import { Alert, ConfirmDialog, Empty } from '../../components/ui.jsx';

// Old patient records (paper charts typed into Excel, or another program's export) brought in
// all at once. Step 1: choose the file and see what will happen to each row (nothing is saved).
// Step 2: import. The rules for each row are in server/services/importRules.js.

const MAX_BYTES = 3 * 1024 * 1024;

// What happens to each kind of row, in the order shown.
const ACTIONS = {
  new: { label: 'New record', chip: 'ok', help: 'Will be added as a new patient (ID verified, from the clinic’s files).' },
  possible_duplicate: { label: 'Check later', chip: 'pending', help: 'Will be added, and listed under Possible duplicates so staff can compare and merge.' },
  exists: { label: 'Already on file', chip: 'info', help: 'Same name and birth date as a record on file. Not added again.' },
  already_imported: { label: 'Imported before', chip: 'info', help: 'This chart number was imported before. Not added again.' },
  duplicate_in_file: { label: 'Repeated in file', chip: 'muted-chip', help: 'The same person appears earlier in this file. Skipped.' },
  error: { label: 'Cannot import', chip: 'alert-chip', help: 'Something is missing or not valid. Fix the row in Excel and upload again.' },
};
const ORDER = Object.keys(ACTIONS);

function readText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('We could not read this file.'));
    reader.readAsText(file, 'utf-8');
  });
}

export default function ImportPatients() {
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [existingMode, setExistingMode] = useState('fill');
  const [show, setShow] = useState('attention'); // attention | all
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const downloadTemplate = async () => {
    setError('');
    try {
      const csv = await api.getText('/patients/import/template');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'saveandsmile-patient-import-template.csv';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  };

  const choose = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    setPreview(null); setResult(null); setError(''); setText(''); setFileName('');
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) {
      setError('This is an Excel workbook. In Excel choose File > Save As > "CSV UTF-8 (Comma delimited)", then choose that file here.');
      return;
    }
    if (file.size > MAX_BYTES) { setError('This file is too large. Please split it into smaller files (about 3,000 rows each).'); return; }
    setBusy(true);
    try {
      const content = await readText(file);
      const res = await api.postCsv('/patients/import/preview', content);
      setText(content); setFileName(file.name); setPreview(res.data);
      setShow('attention');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true); setError('');
    try {
      const res = await api.postCsv(`/patients/import?existing=${existingMode}`, text);
      setResult(res.data); setPreview(null); setText(''); setConfirming(false);
    } catch (err) {
      setError(err.message); setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const summary = preview ? preview.summary : {};
  const toAdd = (summary.new || 0) + (summary.possible_duplicate || 0);
  const onFile = (summary.exists || 0) + (summary.already_imported || 0);
  const rows = preview ? preview.rows.filter((r) => show === 'all' || r.action !== 'new' || r.messages.length) : [];

  return (
    <main className="container page stack">
      <p className="small"><Link to="/staff/patients">← All patients</Link></p>
      <div className="page-header">
        <div>
          <h1>Import old patient records</h1>
          <p>For records the clinic already has: paper charts typed into Excel, or a list from another program.</p>
        </div>
      </div>

      <section className="card stack">
        <h2>1. Prepare the file</h2>
        <ol className="small stack" style={{ paddingLeft: 18 }}>
          <li>Download the template, or use your own sheet. It needs a <strong>Name</strong> column (or <strong>Last name</strong> and <strong>First name</strong>). Birth date, sex, mobile, address, chart number and the other columns in the template are used when present.</li>
          <li>One patient per row. Birth dates like 03/15/1990, 1990-03-15 or March 15, 1990 all work.</li>
          <li>In Excel choose <strong>File &gt; Save As &gt; CSV UTF-8 (Comma delimited)</strong>.</li>
        </ol>
        <div><button type="button" className="btn secondary small" onClick={downloadTemplate}>Download template</button></div>
      </section>

      <section className="card stack">
        <h2>2. Check the file</h2>
        <p className="small muted">Nothing is saved yet. You will see what happens to each row first.</p>
        <label className="btn" style={{ alignSelf: 'flex-start' }}>
          {busy && !preview ? 'Checking…' : 'Choose CSV file'}
          <input type="file" accept=".csv,text/csv,.txt" onChange={choose} disabled={busy} className="sr-only" />
        </label>
        <Alert>{error}</Alert>
      </section>

      {preview && (
        <section className="card stack">
          <h2>3. Review {fileName}</h2>
          {preview.warnings && preview.warnings.length > 0 && <Alert type="warn">{preview.warnings.join(' ')}</Alert>}
          {preview.unknownColumns && preview.unknownColumns.length > 0 && (
            <p className="small muted">Columns not used: {preview.unknownColumns.join(', ')}.</p>
          )}
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {ORDER.filter((a) => summary[a]).map((a) => (
              <span key={a} className={`chip ${ACTIONS[a].chip}`} title={ACTIONS[a].help}>{ACTIONS[a].label}: {summary[a]}</span>
            ))}
          </div>
          <ul className="small">
            {ORDER.filter((a) => summary[a]).map((a) => <li key={a}><strong>{ACTIONS[a].label}:</strong> {ACTIONS[a].help}</li>)}
          </ul>

          {onFile > 0 && (
            <fieldset className="stack" style={{ border: 0, padding: 0 }}>
              <legend className="h-small">For the {onFile} patient{onFile === 1 ? '' : 's'} already on file</legend>
              <label className="check">
                <input type="radio" name="existing" checked={existingMode === 'fill'} onChange={() => setExistingMode('fill')} />
                Fill in only the details their record is missing (nothing already on file is changed)
              </label>
              <label className="check">
                <input type="radio" name="existing" checked={existingMode === 'skip'} onChange={() => setExistingMode('skip')} />
                Leave their records as they are
              </label>
            </fieldset>
          )}

          <div className="row">
            <label className="check small">
              <input type="checkbox" checked={show === 'all'} onChange={(e) => setShow(e.target.checked ? 'all' : 'attention')} />
              Show all rows (otherwise only rows that need a look)
            </label>
          </div>
          {rows.length === 0 ? <Empty>Every row is a plain new record.</Empty> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Row</th><th>Name</th><th>Birth date</th><th>What happens</th><th>Notes</th></tr></thead>
                <tbody>
                  {rows.slice(0, 500).map((r) => (
                    <tr key={r.row}>
                      <td data-label="Row">{r.row}</td>
                      <td data-label="Name" className="cell-title">{r.name || '—'}{r.legacyNo ? <span className="muted small"> (no. {r.legacyNo})</span> : null}</td>
                      <td data-label="Birth date">{r.birthDate ? fmtDate(r.birthDate, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td>
                      <td data-label="What happens"><span className={`chip ${ACTIONS[r.action].chip}`}>{ACTIONS[r.action].label}</span></td>
                      <td data-label="Notes" className="small">
                        {r.matchId && <div><Link to={`/staff/patients/${r.matchId}`} target="_blank" rel="noreferrer">{r.matchName} (#{r.matchId})</Link></div>}
                        {r.messages.join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 500 && <p className="small muted">Showing the first 500 of {rows.length} rows.</p>}
            </div>
          )}

          <div className="row">
            <button type="button" className="btn" disabled={busy || (toAdd === 0 && !(onFile && existingMode === 'fill'))} onClick={() => setConfirming(true)}>
              Import {toAdd} new record{toAdd === 1 ? '' : 's'}
            </button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => { setPreview(null); setText(''); setFileName(''); }}>Choose another file</button>
          </div>
        </section>
      )}

      {confirming && (
        <ConfirmDialog
          title="Import these records?"
          message={`${toAdd} patient record${toAdd === 1 ? '' : 's'} will be added${onFile && existingMode === 'fill' ? `, and missing details filled in for up to ${onFile} record${onFile === 1 ? '' : 's'} on file` : ''}. Rows that cannot be imported are skipped. Records can be edited or merged afterwards, but not deleted.`}
          confirmLabel="Yes, import" busy={busy}
          onCancel={() => setConfirming(false)} onConfirm={runImport}
        />
      )}

      {result && (
        <section className="card stack">
          <h2>Done</h2>
          <Alert type="success">
            {result.created} patient record{result.created === 1 ? '' : 's'} imported{result.filled ? `, ${result.filled} existing record${result.filled === 1 ? '' : 's'} filled in` : ''}.
          </Alert>
          {result.summary.possible_duplicate > 0 && (
            <p>{result.summary.possible_duplicate} of them may be the same person as a record already on file. <Link to="/staff/patients/duplicates">Review possible duplicates</Link></p>
          )}
          {result.summary.error > 0 && <p className="small">{result.summary.error} row{result.summary.error === 1 ? '' : 's'} could not be imported. Fix them in Excel and upload just those rows again; rows already imported are recognised and not added twice.</p>}
          <div className="row"><Link className="btn secondary" to="/staff/patients">Go to patients</Link></div>
        </section>
      )}
    </main>
  );
}
