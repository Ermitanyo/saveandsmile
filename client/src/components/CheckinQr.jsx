import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { fmtDate, fmtTime } from '../lib/format.js';
import { Modal } from './ui.jsx';

// Patient: "Check-in QR" for a confirmed appointment. The front desk scans it on arrival.
export default function CheckinQr({ appointment: a }) {
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState('');

  useEffect(() => {
    if (!open || !a.checkinCode) return;
    QRCode.toDataURL(a.checkinCode, { width: 520, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#2a0838', light: '#ffffff' } })
      .then(setImage)
      .catch(() => setImage(''));
  }, [open, a.checkinCode]);

  if (!a.checkinCode) return null;
  return (
    <>
      <button type="button" className="btn small" onClick={() => setOpen(true)}>Check-in QR</button>
      {open && (
        <Modal title="Show this at the front desk" onClose={() => setOpen(false)}>
          <div className="checkin-qr">
            {image ? <img src={image} alt="Check-in QR code" /> : <div className="qr-placeholder" />}
            <p><strong>{a.service?.name}</strong> · {a.patientName}</p>
            <p className="muted">{fmtDate(a.date)} at {fmtTime(a.startTime)} · {a.doctorName}</p>
            <p className="muted small">Turn your screen brightness up if the scanner has trouble reading it.</p>
          </div>
        </Modal>
      )}
    </>
  );
}
