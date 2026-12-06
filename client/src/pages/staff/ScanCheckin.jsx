import { useCallback, useEffect, useRef, useState } from 'react';
import QrScanner from 'qr-scanner';
import { api } from '../../services/api.js';
import AppointmentRow from '../../components/AppointmentRow.jsx';
import { Alert, Spinner, Toast } from '../../components/ui.jsx';

// Front desk: scan the patient's check-in QR with this device's camera (works on a phone), see the
// appointment, then press "Check in". Pressing "Check in" in Appointments still works the same way.
// Browsers only allow the camera on https pages (or http://localhost on the same computer).
export default function ScanCheckin() {
  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const [cameraError, setCameraError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState(null);
  const [lastCode, setLastCode] = useState('');
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const lookup = useCallback(async (code) => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/appointments/check-in', { code });
      setFound(res.data);
      setLastCode(code);
    } catch (e) {
      setFound(null);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  const stop = () => { scannerRef.current?.stop(); setScanning(false); };

  const start = useCallback(async () => {
    setCameraError('');
    setError('');
    setFound(null);
    if (!window.isSecureContext) {
      setCameraError('The camera only works on a secure (https) address. Open the app with https, or type the code below.');
      return;
    }
    try {
      if (!scannerRef.current) {
        scannerRef.current = new QrScanner(videoRef.current, (result) => {
          scannerRef.current.stop(); // one code at a time
          setScanning(false);
          lookup(result.data);
        }, { preferredCamera: 'environment', highlightScanRegion: true, highlightCodeOutline: true, returnDetailedScanResult: true });
      }
      await scannerRef.current.start();
      setScanning(true);
    } catch (e) {
      setCameraError('We could not open the camera. Allow camera access for this site in the browser settings, or type the code below.');
    }
  }, [lookup]);

  useEffect(() => () => { scannerRef.current?.destroy(); scannerRef.current = null; }, []);

  const notify = (message) => { setToast({ message }); setTimeout(() => setToast(null), 2500); };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Scan check-in</h1><p>Scan the QR code on the patient&apos;s phone, then press Check in.</p></div>
      </div>

      <section className="card stack scan-card">
        <div className={`scan-view${scanning ? ' on' : ''}`}>
          <video ref={videoRef} muted playsInline />
          {!scanning && <div className="scan-idle">Camera is off</div>}
        </div>
        <Alert>{cameraError}</Alert>
        <div className="row">
          {scanning
            ? <button type="button" className="btn secondary" onClick={stop}>Stop camera</button>
            : <button type="button" className="btn large" onClick={start} disabled={busy}>{found || error ? 'Scan next patient' : 'Start scanning'}</button>}
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) lookup(manual.trim()); }}>
          <label className="sr-only" htmlFor="manual-code">Check-in code</label>
          <input id="manual-code" type="text" placeholder="Or type the code (SS1.…)" value={manual} onChange={(e) => setManual(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn secondary" disabled={busy || !manual.trim()}>Find</button>
        </form>
      </section>

      {busy && <Spinner label="Finding the appointment…" />}
      <Alert>{error}</Alert>
      {found && (
        <section className="card">
          <div className="card-title"><h2>Appointment</h2></div>
          {found.status === 'arrived' && <Alert type="success">{found.patientName} is checked in.</Alert>}
          {['confirmed', 'rescheduled'].includes(found.status) && !(found.allowedStatuses || []).includes('arrived') && (
            <Alert type="warn">This appointment is not today, so it cannot be checked in yet.</Alert>
          )}
          <AppointmentRow appointment={found} showPatient onChanged={() => lookup(lastCode)} notify={notify} />
        </section>
      )}
      <Toast toast={toast} />
    </main>
  );
}
