const { Op } = require('sequelize');
// "My family": a patient account (parent or legal guardian, 18+) manages the records of
// their dependents (minors). Each link starts unverified; the clinic verifies it at the child's
// first check-in (see services/guardianRules.js for the full policy).
const { sequelize, PatientRecord, Guardianship } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { parseIdentity, parseProfile } = require('../utils/profileFields');
const { manilaDate } = require('../utils/time');
const { accessibleRecords, loadRecordFor } = require('../services/patientAccess');
const { ageOn, isMinor, canBookFor } = require('../services/ageRules');
const { audit } = require('../services/auditService');
const { checkNewDependent, missingProfileFields, NEEDS_AUTHORIZATION } = require('../services/guardianRules');

const RELATIONSHIPS = ['mother', 'father', 'legal guardian', 'grandparent', 'sibling', 'other relative'];

function shapeEntry({ record, relation, guardianship }, today) {
  const eligibility = canBookFor({ relation, record, guardianship, today });
  return {
    record,
    relation,
    age: ageOn(record.birthDate, today),
    isMinor: isMinor(record.birthDate, today),
    guardianship: guardianship ? {
      id: guardianship.id, relationship: guardianship.relationship, verified: Boolean(guardianship.verifiedAt),
      verifiedAt: guardianship.verifiedAt, adultConsentAt: guardianship.adultConsentAt, active: guardianship.active,
    } : null,
    canBook: eligibility.ok,
    cannotBookReason: eligibility.ok ? null : eligibility.message,
    // Required parts of the patient information form that are still empty (needed before booking).
    profileMissing: missingProfileFields(record).map((m) => m.label),
    needsAuthorizationLetter: Boolean(guardianship && NEEDS_AUTHORIZATION.includes(guardianship.relationship)),
  };
}

// GET /api/family -> me + my dependents, with whether each can be booked right now
exports.list = asyncHandler(async (req, res) => {
  const today = manilaDate(new Date());
  const entries = await accessibleRecords(req.user);
  return ok(res, entries.map((e) => shapeEntry(e, today)));
});

// POST /api/family  { fullName, birthDate, sex?, relationship, profile? }
exports.addDependent = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.string('fullName', { label: 'Full name', min: 2, max: 120 }).date('birthDate', { label: 'Birth date' })
    .oneOf('relationship', RELATIONSHIPS).oneOf('sex', ['female', 'male', 'other']);
  const data = v.done();
  const today = manilaDate(new Date());
  const profile = req.body.profile && typeof req.body.profile === 'object' ? parseProfile(req.body.profile) : {};

  // The patient information form is required, like for the account holder.
  const missing = missingProfileFields(profile);
  if (missing.length) {
    throw new AppError(400, `Please complete the patient information form: ${missing.map((m) => m.label.split(' (')[0].toLowerCase()).join(', ')}.`, 'VALIDATION_ERROR',
      Object.fromEntries(missing.map((m) => [m.field, 'Required'])));
  }
  // Who may be added (guardianRules.js): children only, plausible ages, no duplicates, at most 10.
  const fullName = data.fullName.trim().replace(/\s+/g, ' ');
  const [own, existingCount, duplicate] = await Promise.all([
    PatientRecord.findOne({ where: { userId: req.user.id }, attributes: ['birthDate'] }),
    Guardianship.count({ where: { accountUserId: req.user.id, active: true } }),
    PatientRecord.findOne({
      where: { birthDate: data.birthDate, [Op.and]: sequelize.where(sequelize.fn('lower', sequelize.col('fullName')), fullName.toLowerCase()) },
      attributes: ['id'],
    }),
  ]);
  const check = checkNewDependent({
    guardianBirthDate: own && own.birthDate, childBirthDate: data.birthDate, relationship: data.relationship,
    existingCount, duplicate: Boolean(duplicate), today,
  });
  if (!check.ok) throw new AppError(check.code === 'ALREADY_REGISTERED' ? 409 : 400, check.message, check.code, check.field ? { [check.field]: check.message } : undefined);

  const result = await sequelize.transaction(async (transaction) => {
    const record = await PatientRecord.create({
      ...profile,
      fullName, birthDate: data.birthDate, sex: data.sex,
      // Who brings the child: the account holder
      guardianName: req.user.name, guardianRelationship: data.relationship, guardianPhone: req.user.phone,
      phone: req.user.phone,
      privacyConsent: true, privacyConsentAt: new Date(), // given by the parent / guardian for the child
      createdById: req.user.id,
    }, { transaction });
    const link = await Guardianship.create({
      accountUserId: req.user.id, patientRecordId: record.id, relationship: data.relationship, isPrimary: true,
    }, { transaction });
    await audit({ actor: req.user, action: 'guardian.add_dependent', entity: 'PatientRecord', entityId: record.id, summary: `Guardian added a dependent (${data.relationship}), unverified`, transaction });
    return { record, guardianship: link };
  });
  const letter = NEEDS_AUTHORIZATION.includes(data.relationship) ? ', plus a signed authorization letter from a parent' : '';
  return created(res, shapeEntry({ ...result, relation: 'guardian' }, today),
    `Family member added. On the first visit, bring your ID and ${fullName}'s birth certificate${letter} so the clinic can verify you.`);
});

// PUT /api/family/:recordId  { fullName?, birthDate?, sex?, profile? }  (dependents only; own record is on My Profile)
exports.updateDependent = asyncHandler(async (req, res) => {
  const recordId = parseId(req.params.recordId, 'patient ID');
  const entry = await loadRecordFor(req.user, recordId);
  if (entry.relation !== 'guardian') throw new AppError(400, 'To change your own details, go to My Profile.', 'USE_PROFILE');
  const today = manilaDate(new Date());
  if (!canBookFor({ ...entry, today }).ok) {
    throw new AppError(403, 'You can no longer edit this patient\'s details. Please contact the clinic.', 'GUARDIAN_INACTIVE');
  }
  const identity = parseIdentity({
    fullName: req.body.fullName, birthDate: req.body.birthDate, sex: req.body.sex,
  }, { partial: true });
  // A guardian cannot turn a dependent into an adult record to keep control of it, or the reverse.
  if (identity.birthDate && !isMinor(identity.birthDate, today) && !entry.record.dependentAdult) {
    throw new AppError(400, "To correct an adult patient's birth date, please contact the clinic.", 'VALIDATION_ERROR', { birthDate: 'Birth date would make this patient an adult' });
  }
  const profile = req.body.profile && typeof req.body.profile === 'object' ? parseProfile(req.body.profile) : {};
  await sequelize.transaction(async (transaction) => {
    await entry.record.update({ ...profile, ...identity }, { transaction });
    await audit({ actor: req.user, action: 'guardian.update_dependent', entity: 'PatientRecord', entityId: recordId, summary: 'Guardian edited dependent information', transaction });
  });
  return ok(res, shapeEntry(entry, today), 'Saved');
});

exports.RELATIONSHIPS = RELATIONSHIPS;
