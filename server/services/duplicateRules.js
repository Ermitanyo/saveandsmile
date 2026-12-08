// Pure rules for finding and merging duplicate patient records. No database: tested in
// tests/duplicates.test.js.
//
// One person should have ONE patient record (their form, visits, no-shows and family links).
// Duplicates happen when, for example, a walk-in patient later signs up online, or two parents
// each add the same child. Staff review the possible duplicates and merge them; nothing is merged
// automatically, because a matching name and birth date alone do not prove who someone is.

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);

/** "María D. Santos-Cruz" -> ['maria', 'santos', 'cruz'] (accents, initials and suffixes removed) */
function nameTokens(name) {
  return String(name || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !NAME_SUFFIXES.has(t));
}

/**
 * Do two names look like the same person? Same words in any order, or one name containing all the
 * words of the other (at least two words, e.g. with or without a middle name). Twins such as
 * "Maria Clara Santos" and "Maria Luisa Santos" do NOT match.
 */
function namesMatch(a, b) {
  const sa = new Set(nameTokens(a));
  const sb = new Set(nameTokens(b));
  const [small, big] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  if (small.size === 0) return false;
  if (small.size === 1) return big.size === 1 && [...small][0] === [...big][0];
  return [...small].every((t) => big.has(t));
}

/** Phone numbers compared by their last 10 digits (0917..., +63917... and 917... are the same). */
function samePhone(a, b) {
  const digits = (p) => String(p || '').replace(/\D/g, '').slice(-10);
  const da = digits(a);
  const db = digits(b);
  return da.length >= 7 && da === db;
}

const DAY = 24 * 60 * 60 * 1000;
const daysApart = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY;

/**
 * Why two records may be the same person, or null.
 * Records: { id, fullName, birthDate, phone, guardianPhone, userId }
 * - same birth date and a matching name, or
 * - a matching name and the same phone, when a birth date is missing or the two are under a year
 *   apart (a typo). A parent and their "Jr." child share a name and phone but are years apart.
 * Two records that each have their own login are never offered: two accounts cannot be merged.
 */
function duplicateReason(a, b) {
  if (!a || !b || a.id === b.id) return null;
  if (a.userId && b.userId) return null;
  if (!namesMatch(a.fullName, b.fullName)) return null;
  if (a.birthDate && b.birthDate && a.birthDate === b.birthDate) return 'Same birth date and a similar name';
  const phoneMatch = samePhone(a.phone, b.phone) || samePhone(a.guardianPhone, b.guardianPhone);
  if (!phoneMatch) return null;
  if (!a.birthDate || !b.birthDate) return 'Similar name and the same phone number; one birth date is missing';
  if (daysApart(a.birthDate, b.birthDate) <= 366) return 'Similar name and the same phone number; birth dates are close (a typo?)';
  return null;
}

/** All possible duplicate pairs in a list of records: [{ a, b, reason }]. Fine for a clinic's size. */
function findDuplicatePairs(records) {
  const pairs = [];
  for (let i = 0; i < records.length; i += 1) {
    for (let j = i + 1; j < records.length; j += 1) {
      const reason = duplicateReason(records[i], records[j]);
      if (reason) pairs.push({ a: records[i], b: records[j], reason });
    }
  }
  return pairs;
}

// Fields of the patient form copied from the removed record when the kept record has them empty.
// (Identity, ownership and flags are handled separately in mergePlan.)
const NOT_COPIED = new Set(['id', 'userId', 'createdAt', 'updatedAt', 'createdById', 'privacyConsent', 'privacyConsentAt',
  'dependentAdult', 'onlineBookingOverride']);
const isEmpty = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);

/**
 * What merging `remove` into `keep` changes on the kept record. Returns { ok, changes } or
 * { ok: false, code, message }. Plain objects in, plain object out.
 */
function mergePlan(keep, remove) {
  if (!keep || !remove || keep.id === remove.id) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Choose two different patient records.' };
  }
  if (keep.userId && remove.userId) {
    return { ok: false, code: 'TWO_ACCOUNTS', message: 'Both records have their own login, so they cannot be merged. Please contact the lead doctor.' };
  }
  const changes = {};
  Object.keys(remove).forEach((field) => {
    if (NOT_COPIED.has(field)) return;
    if (isEmpty(keep[field]) && !isEmpty(remove[field])) changes[field] = remove[field];
  });
  // The login moves with the merge, so the patient sees their full history.
  if (!keep.userId && remove.userId) changes.userId = remove.userId;
  // Consent given on either record stays given; flags set by the clinic stay set.
  if (!keep.privacyConsent && remove.privacyConsent) {
    changes.privacyConsent = true;
    changes.privacyConsentAt = remove.privacyConsentAt || null;
  }
  if (!keep.dependentAdult && remove.dependentAdult) changes.dependentAdult = true;
  if (!keep.onlineBookingOverride && remove.onlineBookingOverride) changes.onlineBookingOverride = true;
  return { ok: true, changes };
}

/**
 * Family links after a merge: each account keeps one link to the kept record (the verified one
 * wins), and a link from the patient's own account to their own record is dropped.
 * keepLinks / removeLinks: [{ id, accountUserId, verifiedAt, verifiedById, active }]
 * ownerUserId: the kept record's login after the merge (or null).
 * Returns { move: [ids], drop: [ids], verify: [{ id, verifiedAt, verifiedById }] }
 */
function mergeLinksPlan(keepLinks, removeLinks, ownerUserId) {
  const move = [];
  const drop = [];
  const verify = [];
  const byAccount = new Map(keepLinks.map((l) => [l.accountUserId, l]));
  keepLinks.forEach((l) => { if (ownerUserId && l.accountUserId === ownerUserId) drop.push(l.id); });
  removeLinks.forEach((l) => {
    if (ownerUserId && l.accountUserId === ownerUserId) return drop.push(l.id);
    const existing = byAccount.get(l.accountUserId);
    if (!existing) return move.push(l.id);
    if (!existing.verifiedAt && l.verifiedAt) verify.push({ id: existing.id, verifiedAt: l.verifiedAt, verifiedById: l.verifiedById || null });
    return drop.push(l.id);
  });
  return { move, drop, verify };
}

module.exports = { nameTokens, namesMatch, samePhone, duplicateReason, findDuplicatePairs, mergePlan, mergeLinksPlan };
