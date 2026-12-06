// Pure booking-fee rules (no database, no network). Tested in tests/payments.test.js.
const crypto = require('crypto');

/** Pesos -> centavos, so money is compared as whole numbers (₱200.00 = 20000). */
const toCentavos = (pesos) => Math.round(Number(pesos) * 100);

/**
 * Must this booking pay the fee online?
 * Only patients' own online bookings, only when the fee is switched on and Xendit is set up.
 * Bookings made by the clinic (walk-ins, phone calls) never go through online payment.
 */
function onlineFeeRequired({ settings, bookedByClinic, gatewayConfigured }) {
  return Boolean(settings.bookingFeeEnabled) && !bookedByClinic && gatewayConfigured;
}

/** When an unpaid online booking stops holding its time slot. */
const holdUntil = (now, holdMinutes) => new Date(now.getTime() + holdMinutes * 60000);
const isHoldExpired = ({ holdExpiresAt, now }) => Boolean(holdExpiresAt) && new Date(holdExpiresAt) <= now;

/**
 * The payment that describes an appointment's fee right now: the latest one that is not a
 * failed/expired attempt, or the latest attempt if all failed.
 */
function currentPayment(payments = []) {
  const sorted = [...payments].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b.id - a.id);
  return sorted.find((p) => !['expired', 'failed'].includes(p.status)) || sorted[0] || null;
}

/** "paid" (incl. waived), "pending", "refunded", or "none". Used for labels in the app. */
function feeStatus(payments = []) {
  const p = currentPayment(payments);
  if (!p) return 'none';
  if (p.status === 'paid' || p.status === 'waived') return 'paid';
  if (p.status === 'pending') return 'pending';
  if (p.status === 'refunded') return 'refunded';
  return 'none';
}

/**
 * Should the clinic return the deposit? Only when the CLINIC called off the visit (doctor sick,
 * typhoon closure...), or the payment arrived after the hold had already expired.
 * Rescheduling keeps the deposit on the appointment; patient-requested cancellations and
 * no-shows keep it with the clinic (a doctor can still make an exception: refund with a reason).
 */
function refundDue({ appointment, payments }) {
  const p = currentPayment(payments);
  if (!p || p.status !== 'paid') return false;
  if (appointment.status === 'expired') return true; // paid too late: the slot is gone
  return appointment.status === 'cancelled' && appointment.cancelledBy === 'clinic';
}

// Why a doctor waived a deposit, refunded it outside the rules, or excused a no-show.
const WAIVER_REASONS = {
  medical: 'Medical emergency / hospitalization',
  bereavement: 'Death in the family',
  weather: 'Typhoon / class or work suspension',
  clinic_error: 'Clinic error',
  courtesy: 'First-time courtesy (once a year)',
  other: 'Other (explain in the note)',
};

/**
 * Check a waiver request. `lastCourtesyAt`: when this patient last got a courtesy waiver (or null).
 * Returns { ok: true } or { ok: false, message }.
 */
function checkWaiver({ category, note, lastCourtesyAt, now }) {
  if (!Object.prototype.hasOwnProperty.call(WAIVER_REASONS, category)) return { ok: false, message: 'Please choose a reason.' };
  if (category === 'other' && !(note && note.trim())) return { ok: false, message: 'Please explain the reason in the note.' };
  if (category === 'courtesy' && lastCourtesyAt && now.getTime() - new Date(lastCourtesyAt).getTime() < 365 * 24 * 3600000) {
    return { ok: false, message: 'This patient already had a first-time courtesy in the last 12 months. Please choose another reason.' };
  }
  return { ok: true };
}

/**
 * Xendit webhook check. Xendit puts a secret "webhook verification token" (from its dashboard)
 * in the "x-callback-token" header of every webhook. We compare it with our copy in constant
 * time, so an attacker cannot guess it letter by letter from response times.
 */
function verifyCallbackToken({ given, expected }) {
  if (!given || !expected) return false;
  const a = Buffer.from(String(given), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Xendit only accepts HTTPS "back to the app" links, so localhost (http) gets none. */
const canUseReturnUrls = (publicUrl) => /^https:\/\//i.test(String(publicUrl || ''));

/** Is the paid amount exactly the fee? (protects against a tampered or partial payment) */
const amountMatches = ({ expectedPesos, paidPesos }) => paidPesos !== null && paidPesos !== undefined
  && toCentavos(paidPesos) === toCentavos(expectedPesos);

module.exports = {
  toCentavos, onlineFeeRequired, holdUntil, isHoldExpired, currentPayment, feeStatus, refundDue,
  verifyCallbackToken, canUseReturnUrls, amountMatches, WAIVER_REASONS, checkWaiver,
};
