const { Op } = require('sequelize');
// "My family": a patient account books for the people it looks after: children under 18 and
// adults who need help (elderly, a disability, other). Each link starts unverified; the clinic
// verifies it at the first check-in (see services/guardianRules.js for the full policy).
// A second relative joins with an invite code instead of adding the same person again.
const { sequelize, User, PatientRecord, Guardianship, FamilyInvite, Notification } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { parseIdentity, parseProfile } = require('../utils/profileFields');
const { manilaDate } = require('../utils/time');
const { accessibleRecords, loadRecordFor } = require('../services/patientAccess');
const { ageOn, isMinor, canBookFor } = require('../services/ageRules');
const { audit } = require('../services/auditService');
const {
  checkNewDependent, missingProfileFields, needsGuardianVerification, relationshipFits,
  NEEDS_AUTHORIZATION, RELATIONSHIPS, CARE_NEEDS, MAX_DEPENDENTS,
} = require('../services/guardianRules');
const { duplicateReason } = require('../services/duplicateRules');
const { newInviteCode, hashCode, inviteExpiry, inviteUsable } = require('../services/inviteCodes');

function shapeEntry({ record, relation, guardianship }, today) {
  const eligibility = canBookFor({ relation, record, guardianship, today });
  const minor = isMinor(record.birthDate, today);
  return {
    record,
    relation,
    age: ageOn(record.birthDate, today),
    isMinor: minor,
    guardianship: guardianship ? {
      id: guardianship.id, relationship: guardianship.relationship, verified: Boolean(guardianship.verifiedAt),
      verifiedAt: guardianship.verifiedAt, adultConsentAt: guardianship.adultConsentAt, active: guardianship.active,
      // Whether the clinic still has to check this link at the first visit.
      needsVerification: needsGuardianVerification({ birthDate: record.birthDate, dependentAdult: record.dependentAdult, link: guardianship, today }),
    } : null,
    canBook: eligibility.ok,
    cannotBookReason: eligibility.ok ? null : eligibility.message,
    // Required parts of the patient information form that are still empty (needed before booking).
    profileMissing: missingProfileFields(record).map((m) => m.label),
    needsAuthorizationLetter: Boolean(guardianship && minor && NEEDS_AUTHORIZATION.includes(guardianship.relationship)),
  };
}

/** Is a person with this name and birth date (or name and phone) already on file? */
async function alreadyRegistered({ fullName, birthDate, phone }) {
  const candidates = await PatientRecord.findAll({
    where: { [Op.or]: [{ birthDate }, ...(phone ? [{ phone }] : [])] },
    attributes: ['id', 'fullName', 'birthDate', 'phone', 'guardianPhone', 'userId'],
    limit: 200,
  });
  return candidates.some((c) => duplicateReason({ id: 0, fullName, birthDate, phone, userId: null }, c));
}

// GET /api/family -> me + my dependents, with whether each can be booked right now
exports.list = asyncHandler(async (req, res) => {
  const today = manilaDate(new Date());
  const entries = await accessibleRecords(req.user);
  const out = entries.map((e) => shapeEntry(e, today));
  // On your own entry: who else may book for you (you can remove them).
  const self = out.find((e) => e.relation === 'self');
  if (self) {
    const links = await Guardianship.findAll({
      where: { patientRecordId: self.record.id, active: true },
      include: [{ model: User, as: 'account', attributes: ['id', 'name'] }],
      order: [['id', 'ASC']],
    });
    self.bookedForBy = links.map((l) => ({ id: l.id, name: l.account ? l.account.name : 'Unknown', relationship: l.relationship }));
  }
  return ok(res, out);
});

// DELETE /api/family/me/bookers/:linkId  -> stop someone from booking for you (your own record)
exports.removeBooker = asyncHandler(async (req, res) => {
  const linkId = parseId(req.params.linkId, 'link ID');
  const own = await PatientRecord.findOne({ where: { userId: req.user.id }, attributes: ['id'] });
  const link = own && await Guardianship.findOne({ where: { id: linkId, patientRecordId: own.id, active: true } });
  if (!link) throw new AppError(404, 'We could not find this person in your list.', 'NOT_FOUND');
  await sequelize.transaction(async (transaction) => {
    await link.update({ active: false }, { transaction });
    await audit({ actor: req.user, action: 'family.remove_booker', entity: 'Guardianship', entityId: link.id, summary: 'Patient stopped a relative from booking for them', transaction });
  });
  return ok(res, null, 'They can no longer book for you.');
});

// POST /api/family  { fullName, birthDate, sex?, relationship, careNeed? (adults), profile? }
exports.addDependent = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.string('fullName', { label: 'Full name', min: 2, max: 120 }).date('birthDate', { label: 'Birth date' })
    .oneOf('relationship', RELATIONSHIPS).oneOf('sex', ['female', 'male', 'other']);
  if (req.body.careNeed !== undefined && req.body.careNeed !== null && req.body.careNeed !== '') v.oneOf('careNeed', CARE_NEEDS);
  const data = v.done();
  const today = manilaDate(new Date());
  const profile = req.body.profile && typeof req.body.profile === 'object' ? parseProfile(req.body.profile) : {};

  // The patient information form is required, like for the account holder.
  const missing = missingProfileFields(profile);
  if (missing.length) {
    throw new AppError(400, `Please complete the patient information form: ${missing.map((m) => m.label.split(' (')[0].toLowerCase()).join(', ')}.`, 'VALIDATION_ERROR',
      Object.fromEntries(missing.map((m) => [m.field, 'Required'])));
  }
  // Who may be added (guardianRules.js): children, or adults with a reason; plausible ages; no
  // duplicates (a second relative uses an invite code); at most MAX_DEPENDENTS.
  const fullName = data.fullName.trim().replace(/\s+/g, ' ');
  const minor = isMinor(data.birthDate, today);
  const [own, existingCount, duplicate] = await Promise.all([
    PatientRecord.findOne({ where: { userId: req.user.id }, attributes: ['birthDate'] }),
    Guardianship.count({ where: { accountUserId: req.user.id, active: true } }),
    alreadyRegistered({ fullName, birthDate: data.birthDate, phone: minor ? null : profile.phone }),
  ]);
  const check = checkNewDependent({
    guardianBirthDate: own && own.birthDate, patientBirthDate: data.birthDate, relationship: data.relationship,
    careNeed: data.careNeed, existingCount, duplicate, today,
  });
  if (!check.ok) throw new AppError(check.code === 'ALREADY_REGISTERED' ? 409 : 400, check.message, check.code, check.field ? { [check.field]: check.message } : undefined);

  const result = await sequelize.transaction(async (transaction) => {
    const record = await PatientRecord.create({
      ...profile,
      fullName, birthDate: data.birthDate, sex: data.sex,
      // Who brings them: the account holder
      guardianName: req.user.name, guardianRelationship: data.relationship, guardianPhone: req.user.phone,
      phone: profile.phone || req.user.phone,
      // An adult who needs someone to book for them (checked by the clinic at the first visit)
      dependentAdult: !minor, careNeed: minor ? null : data.careNeed,
      // Given by the parent / relative on the patient's behalf; for an adult the clinic confirms it in person.
      privacyConsent: true, privacyConsentAt: new Date(),
      createdById: req.user.id,
    }, { transaction });
    const link = await Guardianship.create({
      accountUserId: req.user.id, patientRecordId: record.id, relationship: data.relationship, isPrimary: true,
    }, { transaction });
    await audit({
      actor: req.user, action: 'guardian.add_dependent', entity: 'PatientRecord', entityId: record.id,
      summary: `Added a ${minor ? 'child' : `dependent adult (${data.careNeed})`} as their ${data.relationship}, unverified`, transaction,
    });
    return { record, guardianship: link };
  });
  const firstName = fullName.split(' ')[0];
  const message = minor
    ? `Family member added. On the first visit, bring your ID and ${firstName}'s birth certificate${NEEDS_AUTHORIZATION.includes(data.relationship) ? ', plus a signed authorization letter from a parent' : ''} so the clinic can verify you.`
    : `Family member added. On the first visit, bring your ID. The clinic will ask ${firstName} to confirm you may book for them (or see an authorization letter or guardianship papers).`;
  return created(res, shapeEntry({ ...result, relation: 'guardian' }, today), message);
});

// POST /api/family/:recordId/invite -> { code, expiresAt }
// Another relative can then join with the code (POST /api/family/join). Works for the people you
// book for, and for your own record ("let someone book for me", which counts as your consent).
exports.createInvite = asyncHandler(async (req, res) => {
  const recordId = parseId(req.params.recordId, 'patient ID');
  const entry = await loadRecordFor(req.user, recordId);
  const today = manilaDate(new Date());
  if (entry.relation === 'guardian' && !canBookFor({ ...entry, today }).ok) {
    throw new AppError(403, 'You can no longer invite others for this patient. Please contact the clinic.', 'GUARDIAN_INACTIVE');
  }
  const code = newInviteCode();
  const expiresAt = inviteExpiry();
  const selfInvite = entry.relation === 'self';
  await sequelize.transaction(async (transaction) => {
    // One open code per person and inviter: a new code replaces the old one.
    await FamilyInvite.destroy({ where: { patientRecordId: recordId, createdById: req.user.id, usedAt: null }, transaction });
    const invite = await FamilyInvite.create({
      patientRecordId: recordId, createdById: req.user.id, codeHash: hashCode(code), selfInvite, expiresAt,
    }, { transaction });
    await audit({ actor: req.user, action: 'family.invite', entity: 'FamilyInvite', entityId: invite.id, summary: selfInvite ? 'Created an invite to book for themselves' : 'Created a family invite code', transaction });
  });
  return created(res, { code, expiresAt, selfInvite }, 'Invite code created');
});

// POST /api/family/join  { code, relationship }  (rate limited)
exports.joinWithCode = asyncHandler(async (req, res) => {
  const data = new Validator(req.body).string('code', { label: 'Invite code', min: 8, max: 20 }).oneOf('relationship', RELATIONSHIPS).done();
  const codeHash = hashCode(data.code);
  const invalid = () => new AppError(400, 'This invite code is not valid or has expired. Ask your relative for a new one.', 'INVALID_CODE', { code: 'Not valid' });
  if (!codeHash) throw invalid();
  const today = manilaDate(new Date());

  const { record, link } = await sequelize.transaction(async (transaction) => {
    const inv = await FamilyInvite.findOne({ where: { codeHash }, lock: transaction.LOCK.UPDATE, transaction });
    if (!inviteUsable(inv)) throw invalid();
    const rec = await PatientRecord.findByPk(inv.patientRecordId, { transaction });
    if (!rec) throw invalid();
    if (rec.userId === req.user.id || inv.createdById === req.user.id) {
      throw new AppError(400, 'This code is for another relative. Share it with them instead.', 'OWN_CODE', { code: 'Your own code' });
    }
    const minor = isMinor(rec.birthDate, today);
    if (!relationshipFits(data.relationship, minor)) {
      throw new AppError(400, minor ? 'Please choose your relationship to the child.' : 'Please choose your relationship to this person.', 'VALIDATION_ERROR', { relationship: 'Choose another relationship' });
    }
    const existing = await Guardianship.findOne({ where: { accountUserId: req.user.id, patientRecordId: rec.id }, transaction });
    if (existing && existing.active) throw new AppError(409, `You can already book for ${rec.fullName}.`, 'ALREADY_LINKED');
    if (existing) throw new AppError(403, `Booking for ${rec.fullName} from your account was turned off. Please contact the clinic.`, 'GUARDIAN_INACTIVE');
    const count = await Guardianship.count({ where: { accountUserId: req.user.id, active: true }, transaction });
    if (count >= MAX_DEPENDENTS) throw new AppError(400, `One account can book for up to ${MAX_DEPENDENTS} family members. Please contact the clinic.`, 'TOO_MANY_DEPENDENTS');

    const g = await Guardianship.create({
      accountUserId: req.user.id, patientRecordId: rec.id, relationship: data.relationship, isPrimary: false,
      // The patient invited this person themselves: that is their consent to be booked for.
      adultConsentAt: inv.selfInvite ? new Date() : null,
    }, { transaction });
    await inv.update({ usedAt: new Date(), usedById: req.user.id }, { transaction });
    // Tell the person who shared the code, so a code that leaked is noticed.
    await Notification.create({
      userId: inv.createdById,
      message: `${req.user.name} used your invite code and can now book for ${inv.selfInvite ? 'you' : rec.fullName} (as their ${data.relationship}). If this was not you, contact the clinic.`,
    }, { transaction });
    await audit({ actor: req.user, action: 'family.join', entity: 'Guardianship', entityId: g.id, summary: `Joined with an invite code as ${data.relationship}, unverified`, transaction });
    return { record: rec, link: g };
  });
  const entry = shapeEntry({ record, relation: 'guardian', guardianship: link }, today);
  return created(res, entry, `You can now book for ${record.fullName}.${entry.guardianship.needsVerification ? ' Bring your ID on the first visit so the clinic can verify you.' : ''}`);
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
exports.shapeEntry = shapeEntry;
