import { useCallback, useEffect, useRef, useState } from 'react';
import QrScanner from 'qr-scanner';
import { api } from '../../services/api.js';
import AppointmentRow from '../../components/AppointmentRow.jsx';
import { Alert, Spinner, Toast } from '../../components/ui.jsx';

// Front desk: scan the patient's check-in QR with this device's camera (works on a phone). A visit for
// today is checked in at once. Only when a person must confirm something first (a minor's parent is
// here, or a guardian the clinic has not verified) does it wait for the "Check in" button.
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
  const [autoDone, setAutoDone] = useState(false);

  const lookup = useCallback(async (code) => {
    setBusy(true);
    setError('');
    try {
      let res = await api.post('/appointments/check-in', { code });
      const a = res.data;
      const canAuto = ['confirmed', 'rescheduled'].includes(a.status) && (a.allowedStatuses || []).includes('arrived')
        && !a.needsGuardian && !a.needsGuardianVerification;
      setAutoDone(false);
      if (canAuto) {
        await api.patch(`/appointments/${a.id}/status`, { status: 'arrived' });
        res = await api.post('/appointments/check-in', { code });
        setAutoDone(true);
      }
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

  const verifyId = async () => {
    setBusy(true);
    try {
      await api.post(`/patients/${found.patient.id}/verify-identity`);
      notify('ID verified');
      await lookup(lastCode);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const notify = (message) => { setToast({ message }); setTimeout(() => setToast(null), 2500); };

  return (
    <main className="container page stack">
      <div className="page-header">
        <div><h1>Scan check-in</h1><p>Scan the QR code on the patient&apos;s phone. Today&apos;s visits are checked in automatically.</p></div>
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
          {found.status === 'arrived' && <Alert type="success">{found.patientName} is checked in{autoDone ? ' (from the QR code)' : ''}.</Alert>}
          {found.status === 'arrived' && found.patientIdentityVerified === false && found.patient && (
            <div className="verify-box">
              <strong>Pending verification: ask for a valid ID</strong>
              <p className="small">{found.patientName}&apos;s record was made online. Check that the ID{found.patientIsMinor ? ' (or birth certificate)' : ''} matches the name and birth date.</p>
              <button type="button" className="btn small" onClick={verifyId} disabled={busy}>ID checked: verify {found.patientName.split(' ')[0]}</button>
            </div>
          )}
          {['confirmed', 'rescheduled'].includes(found.status) && (found.needsGuardian || found.needsGuardianVerification) && (found.allowedStatuses || []).includes('arrived') && (
            <Alert type="warn">Not checked in yet: {found.needsGuardianVerification ? "check the guardian's documents" : 'confirm a parent or guardian is here'}, then press Check in.</Alert>
          )}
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
