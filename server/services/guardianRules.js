// Pure rules for "My family" (a parent or guardian account managing a child's record) and for the
// patient information form. No database: tested in tests/guardian.test.js.
//
// The clinic's policy ("book now, verify at check-in"):
// - A patient account can add the people it books for:
//   * children under 18, and
//   * adults who need help to book (elderly, a disability, other), marked as "dependent adults".
// - Each link starts "not yet verified". Until the clinic verifies it, the account may have only
//   ONE upcoming visit for that person.
// - At the first check-in, staff check the relative's ID and either the child's birth certificate
//   (or a parent's signed authorization letter for other relatives) or, for an adult, that the adult
//   agrees in person (or an authorization letter / guardianship papers), then tick "verified".
// - A second relative joins with an invite code (no duplicate record); that link is verified the same way.
const { ageOn, isMinor } = require('./ageRules');

const MAX_DEPENDENTS = 10;               // people one account may book for
const UNVERIFIED_UPCOMING_LIMIT = 1;     // upcoming visits allowed before the clinic verifies the link
const MIN_PARENT_AGE_GAP = 12;           // a parent is at least 12 years older than their child
const PARENTS = ['mother', 'father'];
// Your relationship TO THE PATIENT.
const CHILD_RELATIONSHIPS = ['mother', 'father', 'legal guardian', 'grandparent', 'sibling', 'other relative'];
const ADULT_RELATIONSHIPS = ['son or daughter', 'spouse', 'sibling', 'grandchild', 'mother', 'father', 'legal guardian', 'caregiver', 'other relative'];
const RELATIONSHIPS = [...new Set([...CHILD_RELATIONSHIPS, ...ADULT_RELATIONSHIPS])];
// Why an adult needs someone else to book for them.
const CARE_NEEDS = ['elderly', 'disability', 'other'];
// Relatives of a CHILD who are not the parent or legal guardian need a parent's signed authorization letter.
const NEEDS_AUTHORIZATION = ['grandparent', 'sibling', 'other relative'];
// The patient is the older one in these relationships (you are their child or grandchild).
const YOUNGER_RELATIVE = ['son or daughter', 'grandchild'];

/** May this relationship be used for this patient? (children and adults have different lists) */
function relationshipFits(relationship, minor) {
  return (minor ? CHILD_RELATIONSHIPS : ADULT_RELATIONSHIPS).includes(relationship);
}

/**
 * Can this account add this person? Returns { ok } or { ok: false, code, message, field }.
 * patientBirthDate (childBirthDate is the older name), careNeed is required for adults.
 */
function checkNewDependent({ guardianBirthDate, patientBirthDate, childBirthDate, relationship, careNeed, existingCount, duplicate, today }) {
  const birthDate = patientBirthDate || childBirthDate;
  const fail = (code, message, field) => ({ ok: false, code, message, field });
  if (birthDate > today) return fail('VALIDATION_ERROR', 'Birth date cannot be in the future', 'birthDate');
  const minor = isMinor(birthDate, today);
  if (!minor && !CARE_NEEDS.includes(careNeed)) {
    return fail('CARE_NEED_REQUIRED', 'This person is 18 or older. Tell us why they need you to book for them (elderly, a disability, or other).', 'careNeed');
  }
  if (!relationshipFits(relationship, minor)) {
    return fail('VALIDATION_ERROR', minor ? 'Please choose your relationship to the child.' : 'Please choose your relationship to this person.', 'relationship');
  }
  if (existingCount >= MAX_DEPENDENTS) {
    return fail('TOO_MANY_DEPENDENTS', `One account can book for up to ${MAX_DEPENDENTS} family members. Please contact the clinic.`);
  }
  if (guardianBirthDate) {
    if (minor && guardianBirthDate >= birthDate) {
      return fail('VALIDATION_ERROR', 'The child must be younger than you. Please check the birth date.', 'birthDate');
    }
    if (PARENTS.includes(relationship) && ageOn(guardianBirthDate, birthDate) < MIN_PARENT_AGE_GAP) {
      return fail('VALIDATION_ERROR', 'This birth date does not fit a parent and child. Please check it, or choose another relationship.', 'birthDate');
    }
    if (YOUNGER_RELATIVE.includes(relationship) && ageOn(birthDate, guardianBirthDate) < MIN_PARENT_AGE_GAP) {
      return fail('VALIDATION_ERROR', 'This birth date does not fit a parent (or grandparent) and their child. Please check it, or choose another relationship.', 'birthDate');
    }
  }
  if (duplicate) {
    return fail('ALREADY_REGISTERED', 'This person is already registered at the clinic. Ask the relative who added them for an invite code (My family > Invite relative). Lost access to your old account? The front desk can move your family to this account (bring a valid ID).');
  }
  return { ok: true };
}

/** The guardian link of the account that made the booking, if that account is a guardian. */
function bookingLink(guardianships, bookedById) {
  return (guardianships || []).find((g) => g.accountUserId === bookedById && g.active) || null;
}

/**
 * Does the clinic still have to verify this link? Only for children and dependent adults: an adult
 * who invited someone to book for them gave their own consent.
 */
function needsGuardianVerification({ birthDate, dependentAdult, link, today }) {
  return Boolean(link && !link.verifiedAt && (isMinor(birthDate, today) || dependentAdult));
}

/**
 * Before verification a guardian may hold only one upcoming visit for the person.
 * needsVerification: from needsGuardianVerification (when left out, any unverified link counts).
 */
function checkUnverifiedLimit({ link, upcomingCount, needsVerification }) {
  if (needsVerification === false) return { ok: true };
  if (!link || link.verifiedAt || upcomingCount < UNVERIFIED_UPCOMING_LIMIT) return { ok: true };
  return {
    ok: false, code: 'GUARDIAN_NOT_VERIFIED',
    message: 'This family member already has an upcoming visit. You can book more once the clinic has verified you (done at the first visit).',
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
  CHILD_RELATIONSHIPS, ADULT_RELATIONSHIPS, RELATIONSHIPS, CARE_NEEDS, relationshipFits,
  checkNewDependent, bookingLink, needsGuardianVerification, checkUnverifiedLimit, missingProfileFields,
};
