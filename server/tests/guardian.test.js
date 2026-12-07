// "My family" and patient-form rules (services/guardianRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const {
  checkNewDependent, bookingLink, needsGuardianVerification, checkUnverifiedLimit, missingProfileFields, MAX_DEPENDENTS,
} = require('../services/guardianRules');

const today = '2026-12-07';
const base = { guardianBirthDate: '1990-05-01', childBirthDate: '2018-03-10', relationship: 'mother', existingCount: 0, duplicate: false, today };

test('adding a child: allowed for a parent with a plausible age gap', () => {
  assert.strictEqual(checkNewDependent(base).ok, true);
});

test('adding a child: adults, future dates, impossible ages, duplicates and too many are refused', () => {
  assert.strictEqual(checkNewDependent({ ...base, childBirthDate: '1965-01-01' }).code, 'ADULT_NOT_ALLOWED'); // e.g. their mother
  assert.strictEqual(checkNewDependent({ ...base, childBirthDate: '2027-01-01' }).field, 'birthDate');
  assert.strictEqual(checkNewDependent({ ...base, guardianBirthDate: '2019-01-01' }).field, 'birthDate'); // child older than guardian
  assert.strictEqual(checkNewDependent({ ...base, guardianBirthDate: '2008-01-01', childBirthDate: '2016-01-01' }).field, 'birthDate'); // parent only 8 years older
  // the same small gap is fine for a sibling (who will need a parent's authorization letter at the visit)
  assert.strictEqual(checkNewDependent({ ...base, guardianBirthDate: '2008-01-01', childBirthDate: '2016-01-01', relationship: 'sibling' }).ok, true);
  assert.strictEqual(checkNewDependent({ ...base, duplicate: true }).code, 'ALREADY_REGISTERED');
  assert.strictEqual(checkNewDependent({ ...base, existingCount: MAX_DEPENDENTS }).code, 'TOO_MANY_DEPENDENTS');
});

test('check-in: an unverified guardian link must be verified before a child is checked in', () => {
  const links = [{ accountUserId: 7, verifiedAt: null, active: true }, { accountUserId: 9, verifiedAt: new Date(), active: true }];
  const unverified = bookingLink(links, 7);
  assert.strictEqual(needsGuardianVerification({ birthDate: '2018-03-10', link: unverified, today }), true);
  assert.strictEqual(needsGuardianVerification({ birthDate: '2018-03-10', link: bookingLink(links, 9), today }), false); // verified
  assert.strictEqual(needsGuardianVerification({ birthDate: '2018-03-10', link: bookingLink(links, 3), today }), false); // booked by staff
  assert.strictEqual(needsGuardianVerification({ birthDate: '1990-03-10', link: unverified, today }), false); // adult patient
});

test('booking: one upcoming visit until the guardian is verified', () => {
  const link = { verifiedAt: null };
  assert.strictEqual(checkUnverifiedLimit({ link, upcomingCount: 0 }).ok, true);
  assert.strictEqual(checkUnverifiedLimit({ link, upcomingCount: 1 }).code, 'GUARDIAN_NOT_VERIFIED');
  assert.strictEqual(checkUnverifiedLimit({ link: { verifiedAt: new Date() }, upcomingCount: 3 }).ok, true);
  assert.strictEqual(checkUnverifiedLimit({ link: null, upcomingCount: 3 }).ok, true); // own record
});

test('patient information form: required fields', () => {
  const full = {
    address: 'Talisay City', emergencyContactName: 'Ana', emergencyContactPhone: '0917',
    medicalHistory: ['none'], allergyDrug: 'None', medications: 'None',
  };
  assert.deepStrictEqual(missingProfileFields(full), []);
  const missing = missingProfileFields({ ...full, address: '  ', medicalHistory: [] }).map((m) => m.field);
  assert.deepStrictEqual(missing, ['address', 'medicalHistory']);
});
