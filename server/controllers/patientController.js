// Patient records for staff and doctors: search, register walk-ins, view and edit the
// patient information form (contact, medical and dental history). Every view and edit is audit-logged.
const { Op } = require('sequelize');
const models = require('../models');
const { sequelize, PatientRecord, Appointment, Service, User, DoctorProfile, Guardianship } = models;
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { strikesFor } = require('../services/strikeService');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { parseProfile, parseIdentity } = require('../utils/profileFields');
const { manilaDate, manilaTime } = require('../utils/time');
const { audit } = require('../services/auditService');
const { ageOn, isMinor } = require('../services/ageRules');
const { CARE_NEEDS, relationshipFits } = require('../services/guardianRules');
const { findDuplicatePairs } = require('../services/duplicateRules');
const { mergeRecords, replaceAccount } = require('../services/recordAccounts');

const shapeGuardian = (g) => ({
  id: g.id, relationship: g.relationship, isPrimary: g.isPrimary, active: g.active,
  verified: Boolean(g.verifiedAt), verifiedAt: g.verifiedAt, adultConsentAt: g.adultConsentAt,
  verifiedBy: g.verifiedBy ? g.verifiedBy.name : null,
  account: g.account ? { id: g.account.id, name: g.account.name, email: g.account.email, phone: g.account.phone } : null,
});

const likeOf = (s) => ({ [Op.iLike]: `%${s.replace(/[%_\\]/g, '\\$&')}%` });

const shapeListItem = (r) => ({
  id: r.id, fullName: r.fullName, birthDate: r.birthDate, sex: r.sex, phone: r.phone, email: r.email,
  hasAccount: Boolean(r.userId), guardianName: r.guardianName, dependentAdult: r.dependentAdult, careNeed: r.careNeed,
  identityVerified: Boolean(r.identityVerifiedAt), legacyNo: r.legacyNo || null, imported: Boolean(r.importedAt),
  // Filled in by the patient through the QR sign-up form (no staff member and no account behind it).
  selfRegistered: !r.createdById && !r.userId, createdAt: r.createdAt,
});

// GET /api/patients?search=&account=yes|no&age=minor|adult&source=self|clinic&verification=pending|verified&page=1&pageSize=20
// -> { items, total, page, pageSize }
exports.list = asyncHandler(async (req, res) => {
  const where = {};
  const and = [];
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : '';
  if (search) and.push({ [Op.or]: [{ fullName: likeOf(search) }, { legacyNo: likeOf(search) }, { phone: likeOf(search) }, { email: likeOf(search) }, { guardianName: likeOf(search) }] });
  if (req.query.account === 'yes') and.push({ userId: { [Op.ne]: null } });
  if (req.query.account === 'no') and.push({ userId: null });
  // Minor = born less than 18 years before today (Manila).
  const today = manilaDate(new Date());
  const adultCutoff = `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`;
  if (req.query.age === 'minor') and.push({ birthDate: { [Op.gt]: adultCutoff } });
  if (req.query.age === 'adult') and.push({ birthDate: { [Op.lte]: adultCutoff } });
  if (req.query.source === 'self') and.push({ createdById: null, userId: null });
  if (req.query.verification === 'pending') and.push({ identityVerifiedAt: null });
  if (req.query.verification === 'verified') and.push({ identityVerifiedAt: { [Op.ne]: null } });
  if (and.length) where[Op.and] = and;

  const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || 20, 1), 100);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const order = req.query.sort === 'newest' ? [['createdAt', 'DESC']] : [['fullName', 'ASC']];
  const { rows, count } = await PatientRecord.findAndCountAll({ where, order, limit: pageSize, offset: (page - 1) * pageSize });
  return ok(res, { items: rows.map(shapeListItem), total: count, page, pageSize });
});

// Split a request body into the identity part and the paper-form part.
function parseRecordBody(body, { partial }) {
  const identity = parseIdentity(body, { partial });
  const profile = body && body.profile && typeof body.profile === 'object' ? parseProfile(body.profile) : {};
  const extra = {};
  if (body && body.dependentAdult !== undefined) {
    if (typeof body.dependentAdult !== 'boolean') throw new AppError(400, 'Please choose yes or no for "dependent adult".', 'VALIDATION_ERROR');
    extra.dependentAdult = body.dependentAdult;
  }
  if (body && body.careNeed !== undefined) {
    if (body.careNeed !== null && body.careNeed !== '' && !CARE_NEEDS.includes(body.careNeed)) {
      throw new AppError(400, 'Please choose elderly, disability or other.', 'VALIDATION_ERROR', { careNeed: 'Not a valid choice' });
    }
    extra.careNeed = body.careNeed || null;
  }
  return { ...profile, ...identity, ...extra };
}

// Register a patient record (walk-in, phone booking, or a minor brought by a parent).
exports.create = asyncHandler(async (req, res) => {
  const data = parseRecordBody(req.body, { partial: false });
  if (!data.phone && !data.guardianPhone) {
    throw new AppError(400, "Please enter the patient's or the guardian's mobile number.", 'VALIDATION_ERROR', { phone: 'A contact number is required' });
  }
  if (data.privacyConsent === true) data.privacyConsentAt = new Date();
  const record = await sequelize.transaction(async (transaction) => {
    const r = await PatientRecord.create({ ...data, createdById: req.user.id }, { transaction });
    await audit({ actor: req.user, action: 'patient.create', entity: 'PatientRecord', entityId: r.id, summary: 'Registered patient record', transaction });
    return r;
  });
  return created(res, record, 'Patient registered');
});

exports.getOne = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'patient ID');
  const record = await PatientRecord.findByPk(id, { include: [{ model: User, as: 'account', attributes: ['id', 'email', 'isActive'] }] });
  if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');

  const appointments = await Appointment.findAll({
    where: { patientRecordId: id },
    include: [
      { model: Service, as: 'service', attributes: ['id', 'name'] },
      { model: User, as: 'doctor', attributes: ['id'], include: [{ model: DoctorProfile, as: 'doctorProfile', attributes: ['displayName'] }] },
    ],
    order: [['startAt', 'DESC']],
    limit: 50,
  });
  const guardians = await Guardianship.findAll({
    where: { patientRecordId: id },
    include: [
      { model: User, as: 'account', attributes: ['id', 'name', 'email', 'phone'] },
      { model: User, as: 'verifiedBy', attributes: ['id', 'name'] },
    ],
    order: [['id', 'ASC']],
  });
  await audit({ actor: req.user, action: 'patient.view', entity: 'PatientRecord', entityId: id, summary: 'Opened patient detail' });
  const today = manilaDate(new Date());

  const history = appointments.map((a) => ({
    id: a.id, status: a.status, service: a.service ? a.service.name : null,
    doctorName: a.doctor && a.doctor.doctorProfile ? a.doctor.doctorProfile.displayName : null,
    date: manilaDate(a.startAt), startTime: manilaTime(a.startAt), notes: a.notes,
    doctorId: a.doctorId, source: a.source, noShowBy: a.noShowBy, strikeWaived: a.strikeWaived, strikeWaivedReason: a.strikeWaivedReason,
  }));
  const strikes = (await strikesFor([id])).get(id);
  return ok(res, {
    record, hasAccount: Boolean(record.userId), age: ageOn(record.birthDate, today), isMinor: isMinor(record.birthDate, today),
    guardians: guardians.map(shapeGuardian), appointments: history, strikes,
  });
});

exports.update = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'patient ID');
  const record = await PatientRecord.findByPk(id);
  if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');

  const data = parseRecordBody(req.body, { partial: true });
  if (record.privacyConsent && data.privacyConsent !== false) delete data.privacyConsent;
  else if (data.privacyConsent === true) data.privacyConsentAt = new Date();

  const changedParts = [];
  if (req.body.profile) changedParts.push('patient information form');
  if (Object.keys(parseIdentity(req.body, { partial: true })).length) changedParts.push('contact details');
  if (data.dependentAdult !== undefined && data.dependentAdult !== record.dependentAdult) changedParts.push(`dependent adult ${data.dependentAdult ? 'on' : 'off'}`);

  await sequelize.transaction(async (transaction) => {
    await record.update(data, { transaction });
    await audit({
      actor: req.user, action: 'patient.update', entity: 'PatientRecord', entityId: id,
      summary: `Edited ${changedParts.join(', ') || 'patient record'}`, transaction,
    });
  });
  return ok(res, record, 'Patient saved');
});

// PATCH /api/patients/:id/online-booking  { allowed: true|false }  (doctors)
// 3 missed visits pause online booking; a doctor can let this patient book online again.
exports.setOnlineBooking = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'patient ID');
  const record = await PatientRecord.findByPk(id);
  if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
  if (typeof req.body.allowed !== 'boolean') throw new AppError(400, 'Please choose allow or pause.', 'VALIDATION_ERROR');
  await record.update({ onlineBookingOverride: req.body.allowed });
  await audit({ actor: req.user, action: 'patient.online_booking', entity: 'PatientRecord', entityId: id, summary: req.body.allowed ? 'Doctor allowed online booking again' : 'Online booking override removed' });
  return ok(res, { strikes: (await strikesFor([id])).get(id) }, req.body.allowed ? 'Online booking allowed again' : 'Override removed');
});

// ---- Guardians (staff and doctors) -------------------------------------------------

async function loadGuardianship(req) {
  const recordId = parseId(req.params.id, 'patient ID');
  const gid = parseId(req.params.guardianshipId, 'guardian link ID');
  const link = await Guardianship.findOne({ where: { id: gid, patientRecordId: recordId } });
  if (!link) throw new AppError(404, 'We could not find this guardian link.', 'NOT_FOUND');
  return link;
}

// POST /api/patients/:id/guardians  { email, relationship }
// Front desk links a parent's / guardian's online account to an existing patient record (for example
// a child first registered at the desk). Done in person after seeing the documents, so it is verified.
exports.linkGuardian = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'patient ID');
  const { RELATIONSHIPS } = require('./familyController');
  const data = new Validator(req.body).email('email').oneOf('relationship', RELATIONSHIPS).done();
  const record = await PatientRecord.findByPk(id);
  if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
  if (!relationshipFits(data.relationship, isMinor(record.birthDate, manilaDate(new Date())))) {
    throw new AppError(400, 'This relationship does not fit the patient’s age. Please choose another.', 'VALIDATION_ERROR', { relationship: 'Choose another relationship' });
  }
  const account = await User.findOne({ where: { email: data.email, role: 'patient' } });
  if (!account) throw new AppError(404, 'No patient account uses this email. The parent must sign up first.', 'NOT_FOUND', { email: 'No account with this email' });
  if (record.userId === account.id) throw new AppError(400, 'This is the patient’s own account.', 'VALIDATION_ERROR', { email: 'Same person' });
  const existing = await Guardianship.findOne({ where: { accountUserId: account.id, patientRecordId: id } });
  if (existing && existing.active) throw new AppError(409, 'This account is already linked to the patient.', 'ALREADY_LINKED');
  const now = new Date();
  const link = existing
    ? await existing.update({ active: true, relationship: data.relationship, verifiedAt: now, verifiedById: req.user.id })
    : await Guardianship.create({
      accountUserId: account.id, patientRecordId: id, relationship: data.relationship, isPrimary: false, verifiedAt: now, verifiedById: req.user.id,
    });
  await audit({ actor: req.user, action: 'guardian.link', entity: 'Guardianship', entityId: link.id, summary: `Front desk linked a ${data.relationship} account (verified in person)` });
  return created(res, link, `${account.name} can now book for ${record.fullName}.`);
});

// POST /api/patients/:id/guardians/:guardianshipId/verify  (after seeing an ID or birth certificate)
exports.verifyGuardian = asyncHandler(async (req, res) => {
  const link = await loadGuardianship(req);
  const { note } = new Validator(req.body).string('note', { label: 'Document seen', required: false, max: 120 }).done();
  await link.update({ verifiedAt: new Date(), verifiedById: req.user.id });
  await audit({ actor: req.user, action: 'guardian.verify', entity: 'Guardianship', entityId: link.id, summary: `Guardian verified${note ? ` (${note})` : ''}` });
  return ok(res, link, 'Guardian verified');
});

// PATCH /api/patients/:id/guardians/:guardianshipId  { active?, adultConsent? }
// adultConsent: true re-enables booking by this guardian after the patient turned 18 (with the patient's consent).
exports.updateGuardian = asyncHandler(async (req, res) => {
  const link = await loadGuardianship(req);
  const v = new Validator(req.body);
  v.boolean('active').boolean('adultConsent');
  const data = v.done();
  const changes = {};
  if (data.active !== undefined) changes.active = data.active;
  if (data.adultConsent !== undefined) changes.adultConsentAt = data.adultConsent ? new Date() : null;
  if (Object.keys(changes).length === 0) throw new AppError(400, 'There are no changes to save.', 'VALIDATION_ERROR');
  await link.update(changes);
  const parts = [];
  if (data.active !== undefined) parts.push(data.active ? 'link enabled' : 'link disabled');
  if (data.adultConsent !== undefined) parts.push(data.adultConsent ? 'adult patient consented to guardian booking' : 'adult consent removed');
  await audit({ actor: req.user, action: 'guardian.update', entity: 'Guardianship', entityId: link.id, summary: parts.join(', ') });
  return ok(res, link, 'Guardian link updated');
});

// ---- Duplicate records and online accounts (staff and doctors) ---------------------
// The patient record is permanent; an online account is only a way in. Duplicates appear when a
// walk-in patient later signs up online, or when someone lost their old account and made a new one.
// Staff check the person's ID, then merge the records or move the record to the new account.

const DUP_FIELDS = ['id', 'fullName', 'birthDate', 'phone', 'guardianPhone', 'userId', 'createdAt'];

// GET /api/patients/duplicates -> [{ a, b, reason, bothHaveAccounts }] with visit counts and account details
exports.duplicates = asyncHandler(async (req, res) => {
  const records = await PatientRecord.findAll({ attributes: DUP_FIELDS, order: [['id', 'ASC']], raw: true });
  const pairs = findDuplicatePairs(records).slice(0, 100);
  const ids = [...new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))];
  const userIds = [...new Set(pairs.flatMap((p) => [p.a.userId, p.b.userId]).filter(Boolean))];
  const [counts, accounts] = await Promise.all([
    ids.length
      ? Appointment.findAll({
        where: { patientRecordId: { [Op.in]: ids } },
        attributes: ['patientRecordId', [sequelize.fn('COUNT', sequelize.col('id')), 'visits']],
        group: ['patientRecordId'], raw: true,
      })
      : [],
    userIds.length ? User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'email', 'createdAt', 'isActive'], raw: true }) : [],
  ]);
  const visits = new Map(counts.map((c) => [c.patientRecordId, Number(c.visits)]));
  const accountOf = new Map(accounts.map((u) => [u.id, u]));
  const side = (r) => {
    const acc = r.userId ? accountOf.get(r.userId) : null;
    return {
      id: r.id, fullName: r.fullName, birthDate: r.birthDate, phone: r.phone || r.guardianPhone,
      hasAccount: Boolean(r.userId), visits: visits.get(r.id) || 0, createdAt: r.createdAt,
      account: acc ? { id: acc.id, email: acc.email, createdAt: acc.createdAt } : null,
    };
  };
  return ok(res, pairs.map((p) => ({ a: side(p.a), b: side(p.b), reason: p.reason, bothHaveAccounts: Boolean(p.a.userId && p.b.userId) })));
});

// POST /api/patients/:id/merge  { otherId, keepAccountId? }
// Keeps record :id and moves everything from otherId onto it (visits, wait list, family links, the
// login, and any form answers the kept record is missing), then deletes otherId. When both have an
// online account, keepAccountId says which one the patient keeps; the other is switched off.
exports.merge = asyncHandler(async (req, res) => {
  const keepId = parseId(req.params.id, 'patient ID');
  const removeId = parseId(req.body && req.body.otherId, 'other patient ID');
  const keepAccountId = req.body && req.body.keepAccountId ? parseId(req.body.keepAccountId, 'account ID') : undefined;
  const kept = await sequelize.transaction((transaction) => mergeRecords({ keepId, removeId, keepAccountId, actor: req.user, transaction }));
  return ok(res, { id: kept.id }, `Records merged into ${kept.fullName}`);
});

// POST /api/patients/:id/account  { email }
// "Lost access to my account": after checking the patient's ID, give this record the account they
// use now. Their old account (if any) is switched off and the family it booked for moves over.
// Also used to link a walk-in patient's record to the account they just made.
exports.replaceAccount = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'patient ID');
  const { email } = new Validator(req.body).email('email').done();
  const record = await sequelize.transaction((transaction) => replaceAccount({ recordId: id, email, actor: req.user, transaction }));
  return ok(res, { id: record.id }, `${record.fullName} now signs in with ${email}`);
});

// POST /api/patients/:id/verify-identity -> staff saw a valid ID (or the patient is known to the clinic).
// Usually this happens on its own at check-in; this button is for other times (e.g. a visit with no booking).
exports.verifyIdentity = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'patient ID');
  const record = await PatientRecord.findByPk(id);
  if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
  if (record.identityVerifiedAt) return ok(res, { identityVerified: true, identityVerifiedAt: record.identityVerifiedAt }, 'Already verified');
  await record.update({ identityVerifiedAt: new Date(), identityVerifiedById: req.user.id });
  await audit({ actor: req.user, action: 'patient.verify_identity', entity: 'PatientRecord', entityId: id, summary: 'Identity verified by staff' });
  return ok(res, { identityVerified: true, identityVerifiedAt: record.identityVerifiedAt }, 'Identity verified');
});
