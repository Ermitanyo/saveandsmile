// Pure rules for "My family" (a parent or guardian account managing a child's record) and for the
// patient information form. No database: tested in tests/guardian.test.js.
//
// The clinic's policy ("book now, verify at check-in"):
// - Only children under 18 can be added online. Adults (e.g. your mother) need their own account;
//   the front desk can register an adult who needs help.
// - Each link starts "not yet verified". Until the clinic verifies it, the guardian may have only
//   ONE upcoming visit for that child.
// - At the child's first check-in, staff look at the guardian's ID and the child's birth certificate
//   (or a parent's signed authorization letter for other relatives) and tick "verified". The child
//   cannot be checked in before that.
const { ageOn, isMinor } = require('./ageRules');

const MAX_DEPENDENTS = 10;               // children one account may manage
const UNVERIFIED_UPCOMING_LIMIT = 1;     // upcoming visits allowed before the clinic verifies the link
const MIN_PARENT_AGE_GAP = 12;           // a parent is at least 12 years older than their child
const PARENTS = ['mother', 'father'];
// Relatives who are not the parent or legal guardian need a parent's signed authorization letter.
const NEEDS_AUTHORIZATION = ['grandparent', 'sibling', 'other relative'];

/** Can this account add this child? Returns { ok } or { ok: false, code, message, field }. */
function checkNewDependent({ guardianBirthDate, childBirthDate, relationship, existingCount, duplicate, today }) {
  const fail = (code, message, field) => ({ ok: false, code, message, field });
  if (childBirthDate > today) return fail('VALIDATION_ERROR', 'Birth date cannot be in the future', 'birthDate');
  if (!isMinor(childBirthDate, today)) {
    return fail('ADULT_NOT_ALLOWED', 'Only children under 18 can be added. Adults (for example your mother or father) need their own account; the clinic can register them at the front desk.', 'birthDate');
  }
  if (existingCount >= MAX_DEPENDENTS) {
    return fail('TOO_MANY_DEPENDENTS', `One account can manage up to ${MAX_DEPENDENTS} children. Please contact the clinic.`);
  }
  if (guardianBirthDate) {
    if (guardianBirthDate >= childBirthDate) {
      return fail('VALIDATION_ERROR', 'The child must be younger than you. Please check the birth date.', 'birthDate');
    }
    if (PARENTS.includes(relationship) && ageOn(guardianBirthDate, childBirthDate) < MIN_PARENT_AGE_GAP) {
      return fail('VALIDATION_ERROR', 'This birth date does not fit a parent and child. Please check it, or choose another relationship.', 'birthDate');
    }
  }
  if (duplicate) {
    return fail('ALREADY_REGISTERED', 'A patient with this name and birth date is already registered at the clinic. To manage their appointments, ask the front desk to link them to your account (bring your ID and the child\'s birth certificate).');
  }
  return { ok: true };
}

/** The guardian link of the account that made the booking, if that account is a guardian. */
function bookingLink(guardianships, bookedById) {
  return (guardianships || []).find((g) => g.accountUserId === bookedById && g.active) || null;
}

/** Check-in of a child booked by a guardian whose link the clinic has not verified yet. */
function needsGuardianVerification({ birthDate, link, today }) {
  return Boolean(link && !link.verifiedAt && isMinor(birthDate, today));
}

/** Before verification a guardian may hold only one upcoming visit for the child. */
function checkUnverifiedLimit({ link, upcomingCount }) {
  if (!link || link.verifiedAt || upcomingCount < UNVERIFIED_UPCOMING_LIMIT) return { ok: true };
  return {
    ok: false, code: 'GUARDIAN_NOT_VERIFIED',
    message: 'This child already has an upcoming visit. You can book more once the clinic has verified you as their parent or guardian (done at the first visit).',
  };
}

// ---- Patient information form ------------------------------------------------------------------
// Required before a patient can be booked online (own record or a child's).
// (Sex is asked with the name and birth date, so it is not repeated here.)
const REQUIRED_PROFILE = [
  ['address', 'Home address'],
  ['emergencyContactName', 'Emergency contact name'],
  ['emergencyContactPhone', 'Emergency contact number'],
  ['medicalHistory', 'Medical history (tick "None of these" if nothing applies)'],
  ['allergyDrug', 'Drug allergy (write "None" if none)'],
  ['medications', 'Medication taken (write "None" if none)'],
];

/** The required fields that are still empty: [{ field, label }]. Empty list = complete. */
function missingProfileFields(record) {
  const empty = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
  return REQUIRED_PROFILE.filter(([field]) => empty(record && record[field])).map(([field, label]) => ({ field, label }));
}

module.exports = {
  MAX_DEPENDENTS, UNVERIFIED_UPCOMING_LIMIT, MIN_PARENT_AGE_GAP, NEEDS_AUTHORIZATION, REQUIRED_PROFILE,
  checkNewDependent, bookingLink, needsGuardianVerification, checkUnverifiedLimit, missingProfileFields,
};
