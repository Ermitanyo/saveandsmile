import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { CLINIC } from '../../lib/clinic.js';
import { Alert } from '../../components/ui.jsx';

// A printable poster with a QR code that opens "Create your account" (/register).
// Patients scan it, create their account and fill in their patient form in one step, then confirm their email.
export default function SignupQr() {
  const formUrl = `${window.location.origin}/register`;
  const [image, setImage] = useState('');
  const [copied, setCopied] = useState(false);
  const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);

  useEffect(() => {
    QRCode.toDataURL(formUrl, { width: 560, margin: 1, color: { dark: '#3a0c47', light: '#ffffff' } })
      .then(setImage)
      .catch(() => setImage(''));
  }, [formUrl]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(formUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { /* ignore */ }
  };

  return (
    <main className="container page stack">
      <div className="page-header no-print">
        <div>
          <p className="eyebrow"><Link to="/staff/patients">Patients</Link> / Sign-up QR</p>
          <h1>Patient sign-up QR</h1>
          <p>Print this and place it at the front desk. Patients scan it to create their account and fill in their patient form on their phone.</p>
        </div>
        <div className="row">
          <button type="button" className="btn secondary" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
          <button type="button" className="btn" onClick={() => window.print()}>Print poster</button>
        </div>
      </div>

      {local && (
        <div className="no-print">
          <Alert type="warn">
            You are running the app on this computer (localhost), so phones cannot open this QR code yet.
            It will work once the app is deployed (for example on Render). The code updates itself to the live address.
          </Alert>
        </div>
      )}

      <section className="card qr-poster" aria-label="Printable poster">
        <img src="/logo-wide.png" alt={CLINIC.name} className="qr-logo" />
        <h2>New patient? Scan to create your account</h2>
        <p className="muted">Book your visits online and skip the paper form. It takes about 3 minutes.</p>
        {image ? <img className="qr-img" src={image} alt={`QR code for ${formUrl}`} /> : <div className="qr-img" />}
        <ol className="qr-steps">
          <li>Open your phone camera and point it at the code.</li>
          <li>Tap the link, then fill in your details and choose a password.</li>
          <li>Open the confirmation email we send you, and you are ready to book.</li>
        </ol>
        <p className="qr-url">{formUrl}</p>
      </section>
    </main>
  );
}
