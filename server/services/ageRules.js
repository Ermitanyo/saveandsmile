// Pure age and guardian rules (no database). Dates are clinic-local "YYYY-MM-DD" strings,
// so "today" is the date in Manila (see utils/time.manilaDate).
//
// In the Philippines the age of majority is 18:
// - only people 18 or older can have a login account,
// - a minor (under 18) is booked by a parent or legal guardian, who must come to the clinic with them,
// - when a dependent turns 18, the guardian link stops allowing bookings until the patient consents
//   (or staff re-enable it on request, e.g. for a dependent adult).
const AGE_OF_MAJORITY = 18;

/** Whole years between birthDate and today (both "YYYY-MM-DD"). null when the birth date is unknown. */
function ageOn(birthDate, today) {
  if (!birthDate) return null;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1; // birthday not reached yet this year
  return age;
}

/** True only when the birth date is known and the person is under 18. */
function isMinor(birthDate, today) {
  const age = ageOn(birthDate, today);
  return age !== null && age < AGE_OF_MAJORITY;
}

/** Account holders must be 18 or older. */
function canHoldAccount(birthDate, today) {
  const age = ageOn(birthDate, today);
  if (age === null) return { ok: false, code: 'BIRTH_DATE_REQUIRED', message: 'Enter your birth date' };
  if (age < AGE_OF_MAJORITY) {
    return {
      ok: false, code: 'UNDER_18',
      message: 'You must be 18 or older to create an account. A parent or guardian can register and add you as a family member.',
    };
  }
  return { ok: true };
}

/**
 * May this guardian account book for this patient record right now?
 * @param {object} p
 * @param {object} p.record        { fullName, birthDate, dependentAdult }
 * @param {object} p.guardianship  { active, adultConsentAt }
 * @param {string} p.today         "YYYY-MM-DD" (Manila)
 */
function canGuardianBook({ record, guardianship, today }) {
  if (!guardianship || !guardianship.active) {
    return { ok: false, code: 'GUARDIAN_INACTIVE', message: 'You can no longer book for this patient. Please contact the clinic.' };
  }
  if (isMinor(record.birthDate, today)) return { ok: true };
  if (record.dependentAdult) return { ok: true }; // flagged by staff (e.g. needs a carer)
  if (guardianship.adultConsentAt) return { ok: true }; // patient agreed after turning 18 / staff re-enabled
  if (!record.birthDate) {
    return { ok: false, code: 'BIRTH_DATE_REQUIRED', message: `Add ${record.fullName}'s birth date before booking.` };
  }
  return {
    ok: false, code: 'GUARDIAN_ADULT_PATIENT',
    message: `${record.fullName} is 18 or older now, so they book for themselves. If you should keep booking for them, ask the clinic to re-enable it with their consent.`,
  };
}

/** Booking eligibility for one entry from patientAccess.accessibleRecords(). */
function canBookFor({ relation, record, guardianship, today }) {
  if (relation === 'self') return { ok: true };
  return canGuardianBook({ record, guardianship, today });
}

/**
 * A minor may not be treated without a parent or guardian present.
 * Used for "arrived", "in_progress" and "completed".
 */
function guardianPresenceRequired({ birthDate, today }) {
  return isMinor(birthDate, today);
}

module.exports = {
  AGE_OF_MAJORITY, ageOn, isMinor, canHoldAccount, canGuardianBook, canBookFor, guardianPresenceRequired,
};
