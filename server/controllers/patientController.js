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

const shapeGuardian = (g) => ({
  id: g.id, relationship: g.relationship, isPrimary: g.isPrimary, active: g.active,
  verified: Boolean(g.verifiedAt), verifiedAt: g.verifiedAt, adultConsentAt: g.adultConsentAt,
  verifiedBy: g.verifiedBy ? g.verifiedBy.name : null,
  account: g.account ? { id: g.account.id, name: g.account.name, email: g.account.email, phone: g.account.phone } : null,
});

const likeOf = (s) => ({ [Op.iLike]: `%${s.replace(/[%_\\]/g, '\\$&')}%` });

const shapeListItem = (r) => ({
  id: r.id, fullName: r.fullName, birthDate: r.birthDate, sex: r.sex, phone: r.phone, email: r.email,
  hasAccount: Boolean(r.userId), guardianName: r.guardianName, dependentAdult: r.dependentAdult,
  // Filled in by the patient through the QR sign-up form (no staff member and no account behind it).
  selfRegistered: !r.createdById && !r.userId, createdAt: r.createdAt,
});

// GET /api/patients?search=&account=yes|no&age=minor|adult&source=self|clinic&page=1&pageSize=20
// -> { items, total, page, pageSize }
exports.list = asyncHandler(async (req, res) => {
  const where = {};
  const and = [];
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : '';
  if (search) and.push({ [Op.or]: [{ fullName: likeOf(search) }, { phone: likeOf(search) }, { email: likeOf(search) }, { guardianName: likeOf(search) }] });
  if (req.query.account === 'yes') and.push({ userId: { [Op.ne]: null } });
  if (req.query.account === 'no') and.push({ userId: null });
  // Minor = born less than 18 years before today (Manila).
  const today = manilaDate(new Date());
  const adultCutoff = `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`;
  if (req.query.age === 'minor') and.push({ birthDate: { [Op.gt]: adultCutoff } });
  if (req.query.age === 'adult') and.push({ birthDate: { [Op.lte]: adultCutoff } });
  if (req.query.source === 'self') and.push({ createdById: null, userId: null });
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
