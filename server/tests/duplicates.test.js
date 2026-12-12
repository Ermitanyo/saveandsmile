// Duplicate patient records, merging, and family invite codes
// (services/duplicateRules.js, services/inviteCodes.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const {
  namesMatch, samePhone, duplicateReason, findDuplicatePairs, mergePlan, mergeLinksPlan, transferLinksPlan,
} = require('../services/duplicateRules');
const { newInviteCode, normalizeCode, hashCode, inviteUsable } = require('../services/inviteCodes');

test('names: middle names, initials, accents, order and suffixes do not matter', () => {
  assert.ok(namesMatch('Mia Santos', 'Mia D. Santos'));
  assert.ok(namesMatch('María Clara Santos', 'maria clara santos'));
  assert.ok(namesMatch('Santos, Mia', 'Mia Santos'));
  assert.ok(namesMatch('Juan Dela Cruz Jr.', 'Juan Dela Cruz'));
  assert.ok(!namesMatch('Maria Clara Santos', 'Maria Luisa Santos')); // twins
  assert.ok(!namesMatch('Mia Santos', 'Mika Santos'));
  assert.ok(!namesMatch('Mia', 'Mia Santos')); // one word is not enough
});

test('phones: compared by the last 10 digits', () => {
  assert.ok(samePhone('09171234567', '+63 917 123 4567'));
  assert.ok(!samePhone('09171234567', '09181234567'));
  assert.ok(!samePhone('', ''));
});

test('duplicates: same birth date + similar name, or similar name + same phone with a missing or close birth date', () => {
  const walkIn = { id: 1, fullName: 'Juan Santos', birthDate: '1990-04-02', phone: '09171234567', userId: null };
  const online = { id: 2, fullName: 'Juan P. Santos', birthDate: '1990-04-02', phone: '09998887777', userId: 50 };
  assert.ok(duplicateReason(walkIn, online));
  assert.ok(duplicateReason(walkIn, { ...online, birthDate: null, phone: '0917 123 4567' })); // no birth date at the desk
  assert.ok(duplicateReason(walkIn, { ...online, birthDate: '1990-02-04', phone: '09171234567' })); // day/month swapped
  // A parent and their Jr. child: same name and phone, but years apart
  assert.strictEqual(duplicateReason(walkIn, { ...online, fullName: 'Juan Santos Jr.', birthDate: '2015-06-01', phone: '09171234567' }), null);
  assert.strictEqual(duplicateReason(walkIn, { ...online, birthDate: '1991-04-02' }), null); // different birth date, different phone
  assert.ok(duplicateReason({ ...walkIn, userId: 3 }, online)); // lost the old account, made a new one: still found
  assert.strictEqual(findDuplicatePairs([walkIn, online, { id: 3, fullName: 'Ana Reyes', birthDate: '1990-04-02', userId: null }]).length, 1);
});

test('merge: fills empty form fields, moves the login, keeps consent', () => {
  const keep = { id: 1, userId: null, fullName: 'Juan Santos', address: 'Talisay', allergyDrug: '', medicalHistory: [], privacyConsent: false, dependentAdult: false };
  const remove = { id: 2, userId: 50, fullName: 'Juan P. Santos', address: 'Cebu', allergyDrug: 'None', medicalHistory: ['none'], privacyConsent: true, privacyConsentAt: 'x', dependentAdult: false };
  const plan = mergePlan(keep, remove);
  assert.strictEqual(plan.ok, true);
  assert.deepStrictEqual(plan.changes, { allergyDrug: 'None', medicalHistory: ['none'], userId: 50, privacyConsent: true, privacyConsentAt: 'x' });
  assert.strictEqual(plan.retireUserId, null);
  assert.strictEqual(mergePlan(keep, keep).ok, false);
});

test('merge with two logins: staff choose the login to keep; the other is retired', () => {
  const oldAcc = { id: 1, userId: 9, fullName: 'Juan Santos' };
  const newAcc = { id: 2, userId: 50, fullName: 'Juan Santos' };
  assert.strictEqual(mergePlan(oldAcc, newAcc).code, 'CHOOSE_ACCOUNT');
  assert.strictEqual(mergePlan(oldAcc, newAcc, { keepAccountId: 77 }).code, 'CHOOSE_ACCOUNT'); // not one of the two
  const plan = mergePlan(oldAcc, newAcc, { keepAccountId: 50 }); // keep the old record, use the new login
  assert.strictEqual(plan.changes.userId, 50);
  assert.strictEqual(plan.retireUserId, 9);
  const other = mergePlan(oldAcc, newAcc, { keepAccountId: 9 });
  assert.strictEqual(other.changes.userId, undefined);
  assert.strictEqual(other.retireUserId, 50);
});

test('retired login: the family it booked for moves to the new login', () => {
  const fromLinks = [
    { id: 1, patientRecordId: 100, verifiedAt: 'v', verifiedById: 3 }, // child, verified
    { id: 2, patientRecordId: 200, verifiedAt: null }, // grandmother
    { id: 3, patientRecordId: 300, verifiedAt: null }, // the new login's own record
  ];
  const toLinks = [{ id: 9, patientRecordId: 100, verifiedAt: null }]; // the new login re-added the child
  const plan = transferLinksPlan(fromLinks, toLinks, 300);
  assert.deepStrictEqual(plan.move, [2]);
  assert.deepStrictEqual(plan.drop.sort(), [1, 3]);
  assert.deepStrictEqual(plan.verify, [{ id: 9, verifiedAt: 'v', verifiedById: 3 }]);
});

test('merge: family links are de-duplicated and the verified one wins', () => {
  const keepLinks = [{ id: 10, accountUserId: 7, verifiedAt: null }, { id: 11, accountUserId: 50, verifiedAt: null }];
  const removeLinks = [{ id: 20, accountUserId: 7, verifiedAt: 'v', verifiedById: 3 }, { id: 21, accountUserId: 8, verifiedAt: null }];
  const plan = mergeLinksPlan(keepLinks, removeLinks, 50);
  assert.deepStrictEqual(plan.move, [21]);
  assert.deepStrictEqual(plan.drop.sort(), [11, 20]); // 11: the patient's own account; 20: same account as 10
  assert.deepStrictEqual(plan.verify, [{ id: 10, verifiedAt: 'v', verifiedById: 3 }]);
});

test('invite codes: readable, normalised, hashed, single use and expiring', () => {
  const code = newInviteCode();
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.strictEqual(normalizeCode(code.toLowerCase().replace('-', ' ')), code.replace('-', ''));
  assert.strictEqual(hashCode(code), hashCode(code.replace('-', '')));
  assert.strictEqual(hashCode('O0O0-I1I1'), null); // look-alike characters are never in a code
  const now = new Date('2026-12-08T00:00:00Z');
  assert.ok(inviteUsable({ usedAt: null, expiresAt: '2026-12-10T00:00:00Z' }, now));
  assert.ok(!inviteUsable({ usedAt: now, expiresAt: '2026-12-10T00:00:00Z' }, now));
  assert.ok(!inviteUsable({ usedAt: null, expiresAt: '2026-12-07T00:00:00Z' }, now));
});
