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
  assert.strictEqual(checkNewDependent({ ...base, childBirthDate: '1965-01-01' }).code, 'CARE_NEED_REQUIRED'); // an adult needs a reason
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

test('adding an adult who needs help: needs a reason and an adult relationship', () => {
  const adult = { guardianBirthDate: '1990-05-01', patientBirthDate: '1950-02-02', relationship: 'son or daughter', careNeed: 'elderly', existingCount: 0, duplicate: false, today };
  assert.strictEqual(checkNewDependent(adult).ok, true);
  assert.strictEqual(checkNewDependent({ ...adult, careNeed: undefined }).code, 'CARE_NEED_REQUIRED');
  assert.strictEqual(checkNewDependent({ ...adult, careNeed: 'disability', relationship: 'caregiver' }).ok, true);
  assert.strictEqual(checkNewDependent({ ...adult, careNeed: 'disability', relationship: 'mother', patientBirthDate: '2000-01-01', guardianBirthDate: '1970-01-01' }).ok, true); // adult child with a disability
  // "son or daughter" of someone only 5 years older does not fit
  assert.strictEqual(checkNewDependent({ ...adult, patientBirthDate: '1985-01-01' }).field, 'birthDate');
  // child-only relationships and adult-only relationships are kept apart
  assert.strictEqual(checkNewDependent({ ...base, relationship: 'spouse' }).field, 'relationship');
  assert.strictEqual(checkNewDependent({ ...adult, relationship: 'grandparent' }).field, 'relationship');
  assert.strictEqual(checkNewDependent({ ...adult, duplicate: true }).code, 'ALREADY_REGISTERED');
});

test('verification: children and dependent adults booked by a relative; not an adult who invited them', () => {
  const link = { accountUserId: 7, verifiedAt: null, active: true };
  assert.strictEqual(needsGuardianVerification({ birthDate: '1950-02-02', dependentAdult: true, link, today }), true);
  assert.strictEqual(needsGuardianVerification({ birthDate: '1950-02-02', dependentAdult: false, link, today }), false);
  assert.strictEqual(checkUnverifiedLimit({ link, upcomingCount: 1, needsVerification: false }).ok, true);
  assert.strictEqual(checkUnverifiedLimit({ link, upcomingCount: 1, needsVerification: true }).code, 'GUARDIAN_NOT_VERIFIED');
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
