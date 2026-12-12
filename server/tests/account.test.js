// New patient accounts (services/accountRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const R = require('../services/accountRules');

const today = '2026-12-06';
const good = { name: 'Juan Dela Cruz', phone: '09171234567', birthDate: '1990-04-12', sex: 'male', privacyConsent: true };

test('a complete sign-up form becomes the patient record', () => {
  const r = R.ownRecordFromForm(good, today);
  assert.strictEqual(r.fullName, 'Juan Dela Cruz');
  assert.strictEqual(r.birthDate, '1990-04-12');
  assert.strictEqual(r.sex, 'male');
  assert.strictEqual(r.privacyConsent, true);
});

test('privacy consent, birth date and adult age are required', () => {
  assert.throws(() => R.ownRecordFromForm({ ...good, privacyConsent: false }, today), (e) => Boolean(e.errors && e.errors.privacyConsent));
  assert.throws(() => R.ownRecordFromForm({ ...good, birthDate: '' }, today), (e) => Boolean(e.errors && e.errors.birthDate));
  assert.throws(() => R.ownRecordFromForm({ ...good, birthDate: '2015-01-01' }, today), (e) => Boolean(e.errors && e.errors.birthDate)); // a child
  assert.throws(() => R.ownRecordFromForm({ ...good, sex: 'robot' }, today), (e) => Boolean(e.errors && e.errors.sex));
});

test('incomplete sign-up data does not create a record (patient finishes the form later)', () => {
  assert.strictEqual(R.ownRecordFromSignup({ name: 'Ana' }, today), null);
  assert.strictEqual(R.ownRecordFromSignup(undefined, today), null);
  assert.ok(R.ownRecordFromSignup(good, today));
});

// --- Signing up again with the same email (old login deleted) ---
const { relinkDecision } = require('../services/accountRules');

const patientAcc = { role: 'patient', isActive: true };
test('relink: deleted old login + confirmed new email gets the account back', () => {
  assert.deepStrictEqual(relinkDecision({ account: patientAcc, oldLogin: 'gone', newEmailConfirmed: true }), { ok: true });
  assert.deepStrictEqual(relinkDecision({ account: patientAcc, oldLogin: 'none', newEmailConfirmed: true }), { ok: true });
});
test('relink: refused while the old login still exists or cannot be checked', () => {
  assert.strictEqual(relinkDecision({ account: patientAcc, oldLogin: 'exists', newEmailConfirmed: true }).code, 'EMAIL_TAKEN');
  assert.strictEqual(relinkDecision({ account: patientAcc, oldLogin: 'unknown', newEmailConfirmed: true }).code, 'EMAIL_TAKEN');
});
test('relink: needs a confirmed email; never for clinic accounts or replaced logins', () => {
  assert.strictEqual(relinkDecision({ account: patientAcc, oldLogin: 'gone', newEmailConfirmed: false }).code, 'EMAIL_NOT_CONFIRMED');
  assert.strictEqual(relinkDecision({ account: { role: 'staff', isActive: true }, oldLogin: 'gone', newEmailConfirmed: true }).code, 'EMAIL_TAKEN');
  assert.strictEqual(relinkDecision({ account: { role: 'patient', isActive: false }, oldLogin: 'gone', newEmailConfirmed: true }).code, 'ACCOUNT_REPLACED');
});
