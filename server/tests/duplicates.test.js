// Duplicate patient records, merging, and family invite codes
// (services/duplicateRules.js, services/inviteCodes.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const {
  namesMatch, samePhone, duplicateReason, findDuplicatePairs, mergePlan, mergeLinksPlan,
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
  assert.strictEqual(duplicateReason({ ...walkIn, userId: 3 }, online), null); // two logins cannot be merged
  assert.strictEqual(findDuplicatePairs([walkIn, online, { id: 3, fullName: 'Ana Reyes', birthDate: '1990-04-02', userId: null }]).length, 1);
});

test('merge: fills empty form fields, moves the login, keeps consent; never merges two logins', () => {
  const keep = { id: 1, userId: null, fullName: 'Juan Santos', address: 'Talisay', allergyDrug: '', medicalHistory: [], privacyConsent: false, dependentAdult: false };
  const remove = { id: 2, userId: 50, fullName: 'Juan P. Santos', address: 'Cebu', allergyDrug: 'None', medicalHistory: ['none'], privacyConsent: true, privacyConsentAt: 'x', dependentAdult: false };
  const plan = mergePlan(keep, remove);
  assert.strictEqual(plan.ok, true);
  assert.deepStrictEqual(plan.changes, { allergyDrug: 'None', medicalHistory: ['none'], userId: 50, privacyConsent: true, privacyConsentAt: 'x' });
  assert.strictEqual(mergePlan({ ...keep, userId: 9 }, remove).code, 'TWO_ACCOUNTS');
  assert.strictEqual(mergePlan(keep, keep).ok, false);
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
