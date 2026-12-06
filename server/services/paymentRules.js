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
 * Should the clinic return the fee? Only for a PAID fee when the clinic cancelled, the patient
 * cancelled early enough (not a late cancellation), or the payment arrived after the hold expired.
 * Late cancellations and no-shows keep the fee.
 */
function refundDue({ appointment, payments }) {
  const p = currentPayment(payments);
  if (!p || p.status !== 'paid') return false;
  if (appointment.status === 'expired') return true; // paid after the hold ran out: the slot is gone
  if (appointment.status !== 'cancelled') return false;
  return appointment.cancelledBy === 'clinic' || !appointment.cancelledLate;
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
  verifyCallbackToken, canUseReturnUrls, amountMatches,
};
