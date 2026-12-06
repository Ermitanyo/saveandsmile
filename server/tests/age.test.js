// Phase 2 rules: age, minors, guardian booking. No database.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../services/ageRules');

const TODAY = '2026-12-03';

test('age counts whole years and respects the birthday', () => {
  assert.strictEqual(A.ageOn('2008-12-03', TODAY), 18); // 18th birthday today
  assert.strictEqual(A.ageOn('2008-12-04', TODAY), 17); // tomorrow
  assert.strictEqual(A.ageOn('2000-02-29', '2026-02-28'), 25); // leap-day birthday not reached yet
  assert.strictEqual(A.ageOn('2000-02-29', '2026-03-01'), 26);
  assert.strictEqual(A.ageOn(null, TODAY), null);
});

test('a minor is under 18; unknown birth date is not treated as a minor', () => {
  assert.ok(A.isMinor('2008-12-04', TODAY));
  assert.ok(!A.isMinor('2008-12-03', TODAY));
  assert.ok(!A.isMinor(null, TODAY));
});

test('only people 18 or older can hold an account', () => {
  assert.strictEqual(A.canHoldAccount('2008-12-03', TODAY).ok, true);
  assert.strictEqual(A.canHoldAccount('2008-12-04', TODAY).code, 'UNDER_18');
  assert.strictEqual(A.canHoldAccount(null, TODAY).code, 'BIRTH_DATE_REQUIRED');
});

test('a guardian can book for a minor, even before the link is verified', () => {
  const r = A.canGuardianBook({ record: { fullName: 'Mia', birthDate: '2018-05-01' }, guardianship: { active: true, verifiedAt: null }, today: TODAY });
  assert.strictEqual(r.ok, true);
});

test('when the dependent turns 18, guardian booking stops until consent or staff re-enable', () => {
  const record = { fullName: 'Leo', birthDate: '2008-12-01', dependentAdult: false };
  assert.strictEqual(A.canGuardianBook({ record, guardianship: { active: true }, today: TODAY }).code, 'GUARDIAN_ADULT_PATIENT');
  assert.strictEqual(A.canGuardianBook({ record, guardianship: { active: true, adultConsentAt: new Date() }, today: TODAY }).ok, true);
  assert.strictEqual(A.canGuardianBook({ record: { ...record, dependentAdult: true }, guardianship: { active: true }, today: TODAY }).ok, true);
});

test('inactive guardian links and adults without a birth date cannot be booked by a guardian', () => {
  assert.strictEqual(A.canGuardianBook({ record: { fullName: 'Mia', birthDate: '2018-05-01' }, guardianship: { active: false }, today: TODAY }).code, 'GUARDIAN_INACTIVE');
  assert.strictEqual(A.canGuardianBook({ record: { fullName: 'X', birthDate: null }, guardianship: { active: true }, today: TODAY }).code, 'BIRTH_DATE_REQUIRED');
});

test('patients always book for themselves; guardian presence is required only for minors', () => {
  assert.strictEqual(A.canBookFor({ relation: 'self', record: {}, guardianship: null, today: TODAY }).ok, true);
  assert.ok(A.guardianPresenceRequired({ birthDate: '2015-01-01', today: TODAY }));
  assert.ok(!A.guardianPresenceRequired({ birthDate: '1990-01-01', today: TODAY }));
});
