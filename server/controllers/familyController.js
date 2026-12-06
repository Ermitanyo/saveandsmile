// "My family": a patient account (parent or legal guardian, 18+) manages the records of
// their dependents (minors). Each link starts unverified until staff see an ID or birth certificate.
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
    .oneOf('relationship', RELATIONSHIPS);
  if (req.body && req.body.sex) v.oneOf('sex', ['female', 'male', 'other']);
  const today = manilaDate(new Date());
  if (v.data.birthDate && v.data.birthDate > today) v.fail('birthDate', 'Birth date cannot be in the future');
  if (v.data.birthDate && v.data.birthDate <= today && !isMinor(v.data.birthDate, today)) {
    v.fail('birthDate', 'Family members you add must be under 18. Adults create their own account (the clinic can help if they need assistance).');
  }
  const data = v.done();
  const profile = req.body.profile && typeof req.body.profile === 'object' ? parseProfile(req.body.profile) : {};

  const result = await sequelize.transaction(async (transaction) => {
    const record = await PatientRecord.create({
      ...profile,
      fullName: data.fullName, birthDate: data.birthDate, sex: data.sex || null,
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
  return created(res, shapeEntry({ ...result, relation: 'guardian' }, today),
    'Family member added. Please bring an ID or birth certificate on the first visit so the clinic can verify you as the guardian.');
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
