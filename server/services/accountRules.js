// Pure rules for new patient accounts (no database, no network). Tested in tests/account.test.js.
const { Validator } = require('../utils/validate');
const { canHoldAccount } = require('./ageRules');

/**
 * Checks the patient form a person filled in when creating their account and returns the fields
 * for their own PatientRecord. Throws a validation AppError (field messages) when something is
 * missing or wrong, so the same rules apply at sign-up and on the "complete your form" page.
 *   input: { name, phone, birthDate, sex?, privacyConsent }
 *   today: "YYYY-MM-DD" in Manila
 */
function ownRecordFromForm(input, today) {
  const v = new Validator(input || {});
  v.string('name', { label: 'Full name', min: 2, max: 120 }).phone().date('birthDate', { label: 'Birth date' });
  if (!input || input.privacyConsent !== true) v.fail('privacyConsent', 'You must agree to the privacy notice to create an account');
  if (v.data.birthDate) {
    const age = canHoldAccount(v.data.birthDate, today);
    if (!age.ok) v.fail('birthDate', age.message);
  }
  if (input && input.sex !== undefined && input.sex !== null && input.sex !== '') v.oneOf('sex', ['female', 'male', 'other']);
  const data = v.done();
  return {
    fullName: data.name, phone: data.phone, birthDate: data.birthDate, sex: data.sex || null,
    privacyConsent: true,
  };
}

/** The sign-up form travels inside Supabase's user_metadata. Returns the record fields or null if incomplete. */
function ownRecordFromSignup(metadata, today) {
  try {
    return ownRecordFromForm(metadata, today);
  } catch (e) {
    return null; // the patient finishes the form on the "complete your patient form" page instead
  }
}

/**
 * A new login (Supabase) signs in with an email that an app account already uses.
 * The same person may take that account back only when:
 *  - it is a patient account that is still active (clinic accounts are linked by the lead doctor;
 *    a login the front desk replaced stays retired),
 *  - its old login no longer exists (deleted in Supabase) or it never had one, and
 *  - the new login's email is confirmed (proof they own the email).
 * oldLogin: 'none' | 'gone' | 'exists' | 'unknown' (could not check).
 * Returns { ok: true } or { ok: false, code, message }.
 */
function relinkDecision({ account, oldLogin, newEmailConfirmed }) {
  if (account.role !== 'patient') {
    return { ok: false, code: 'EMAIL_TAKEN', message: 'This email belongs to a clinic account. Please ask the lead doctor to set up your login.' };
  }
  if (!account.isActive) {
    return { ok: false, code: 'ACCOUNT_REPLACED', message: 'This email was used for an older account that the clinic has replaced. Please sign in with the account you use now, or contact the clinic.' };
  }
  if (oldLogin === 'exists' || oldLogin === 'unknown') {
    return { ok: false, code: 'EMAIL_TAKEN', message: 'This email belongs to an existing account. Please contact the clinic to link it.' };
  }
  if (!newEmailConfirmed) {
    return { ok: false, code: 'EMAIL_NOT_CONFIRMED', message: 'Please confirm your email first (open the link we sent you), then sign in again.' };
  }
  return { ok: true };
}

module.exports = { ownRecordFromForm, ownRecordFromSignup, relinkDecision };
