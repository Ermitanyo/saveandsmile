// Booking-fee rules (services/paymentRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const R = require('../services/paymentRules');

test('pesos to centavos', () => {
  assert.strictEqual(R.toCentavos(200), 20000);
  assert.strictEqual(R.toCentavos('199.99'), 19999);
  assert.strictEqual(R.toCentavos(0.1 + 0.2), 30);
});

test('online fee only for patient bookings, fee on, Xendit configured', () => {
  const on = { bookingFeeEnabled: 1 };
  assert.strictEqual(R.onlineFeeRequired({ settings: on, bookedByClinic: false, gatewayConfigured: true }), true);
  assert.strictEqual(R.onlineFeeRequired({ settings: on, bookedByClinic: true, gatewayConfigured: true }), false);
  assert.strictEqual(R.onlineFeeRequired({ settings: on, bookedByClinic: false, gatewayConfigured: false }), false);
  assert.strictEqual(R.onlineFeeRequired({ settings: { bookingFeeEnabled: 0 }, bookedByClinic: false, gatewayConfigured: true }), false);
});

test('hold expiry', () => {
  const now = new Date('2026-12-03T10:00:00Z');
  const until = R.holdUntil(now, 30);
  assert.strictEqual(until.toISOString(), '2026-12-03T10:30:00.000Z');
  assert.strictEqual(R.isHoldExpired({ holdExpiresAt: until, now }), false);
  assert.strictEqual(R.isHoldExpired({ holdExpiresAt: until, now: new Date('2026-12-03T10:30:00Z') }), true);
  assert.strictEqual(R.isHoldExpired({ holdExpiresAt: null, now }), false);
});

test('current payment and fee status ignore failed / expired attempts', () => {
  const p = (id, status) => ({ id, status, createdAt: `2026-12-03T10:0${id}:00Z` });
  assert.strictEqual(R.feeStatus([]), 'none');
  assert.strictEqual(R.feeStatus([p(1, 'expired'), p(2, 'paid')]), 'paid');
  assert.strictEqual(R.feeStatus([p(1, 'paid'), p(2, 'expired')]), 'paid'); // a later failed retry does not hide the payment
  assert.strictEqual(R.feeStatus([p(1, 'waived')]), 'paid');
  assert.strictEqual(R.feeStatus([p(1, 'expired')]), 'none');
});

test('deposit is returned only when the clinic cancels or the payment came after the hold expired', () => {
  const paid = [{ id: 1, status: 'paid', createdAt: '2026-12-01T00:00:00Z' }];
  const c = (over) => ({ status: 'cancelled', cancelledBy: 'patient', ...over });
  assert.strictEqual(R.refundDue({ appointment: c({}), payments: paid }), false); // patient asked: deposit kept
  assert.strictEqual(R.refundDue({ appointment: c({ cancelledBy: 'clinic' }), payments: paid }), true);
  assert.strictEqual(R.refundDue({ appointment: { status: 'no_show' }, payments: paid }), false);
  assert.strictEqual(R.refundDue({ appointment: { status: 'rescheduled' }, payments: paid }), false); // deposit moves along
  assert.strictEqual(R.refundDue({ appointment: c({ cancelledBy: 'clinic' }), payments: [] }), false);
  assert.strictEqual(R.refundDue({ appointment: { status: 'expired' }, payments: paid }), true); // paid too late
});

test('webhook token: only the exact token passes', () => {
  const expected = 'test-webhook-token-123';
  assert.strictEqual(R.verifyCallbackToken({ given: expected, expected }), true);
  assert.strictEqual(R.verifyCallbackToken({ given: 'test-webhook-token-124', expected }), false);
  assert.strictEqual(R.verifyCallbackToken({ given: 'short', expected }), false);
  assert.strictEqual(R.verifyCallbackToken({ given: undefined, expected }), false);
  assert.strictEqual(R.verifyCallbackToken({ given: expected, expected: '' }), false); // not set up: reject everything
});

test('return links only for an https app address', () => {
  assert.strictEqual(R.canUseReturnUrls('https://saveandsmile.onrender.com'), true);
  assert.strictEqual(R.canUseReturnUrls('http://localhost:5173'), false);
  assert.strictEqual(R.canUseReturnUrls(''), false);
});

test('amount check', () => {
  assert.strictEqual(R.amountMatches({ expectedPesos: '200.00', paidPesos: 200 }), true);
  assert.strictEqual(R.amountMatches({ expectedPesos: 200, paidPesos: 199.99 }), false);
  assert.strictEqual(R.amountMatches({ expectedPesos: 200, paidPesos: null }), false);
});

test('waiver reasons: a category is required, "other" needs a note, courtesy once a year', () => {
  const now = new Date('2026-12-06T10:00:00+08:00');
  assert.strictEqual(R.checkWaiver({ category: 'medical', now }).ok, true);
  assert.strictEqual(R.checkWaiver({ category: 'because', now }).ok, false);
  assert.strictEqual(R.checkWaiver({ category: 'other', note: '  ', now }).ok, false);
  assert.strictEqual(R.checkWaiver({ category: 'other', note: 'Flooded road', now }).ok, true);
  assert.strictEqual(R.checkWaiver({ category: 'courtesy', lastCourtesyAt: '2026-06-01T00:00:00Z', now }).ok, false);
  assert.strictEqual(R.checkWaiver({ category: 'courtesy', lastCourtesyAt: '2025-11-01T00:00:00Z', now }).ok, true);
  assert.strictEqual(R.checkWaiver({ category: 'courtesy', lastCourtesyAt: null, now }).ok, true);
});
