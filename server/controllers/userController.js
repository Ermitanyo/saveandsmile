const { Op } = require('sequelize');
const { sequelize, User, PatientRecord, DoctorProfile } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { parseProfile } = require('../utils/profileFields');
const { audit } = require('../services/auditService');
const { sessionInfo } = require('./authController');
const { createConfirmedLogin, deleteLogin } = require('../services/supabaseAuth');

// ---- Current user -----------------------------------------------------------------

exports.getMe = asyncHandler(async (req, res) => ok(res, await sessionInfo(req.user)));

// Account name and phone. Patients also send `profile`: the paper-form fields of their own record.
exports.updateMe = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.string('name', { label: 'Full name', min: 2, max: 120 }).phone();
  const data = v.done();
  const profile = req.user.role === 'patient' && req.body.profile && typeof req.body.profile === 'object'
    ? parseProfile(req.body.profile) : null;

  await sequelize.transaction(async (transaction) => {
    await req.user.update({ name: data.name, phone: data.phone }, { transaction });
    if (req.user.role === 'patient') {
      const record = await PatientRecord.findOne({ where: { userId: req.user.id }, transaction });
      if (record) {
        const changes = { ...(profile || {}), fullName: data.name, phone: data.phone };
        // Once given, privacy consent is not silently removed by a partial save.
        if (record.privacyConsent && changes.privacyConsent !== false) delete changes.privacyConsent;
        else if (changes.privacyConsent === true) changes.privacyConsentAt = new Date();
        await record.update(changes, { transaction });
        await audit({ actor: req.user, action: 'patient.self_update', entity: 'PatientRecord', entityId: record.id, summary: 'Patient updated own information', transaction });
      }
    }
  });
  return ok(res, await sessionInfo(req.user), 'Profile updated');
});

// ---- Staff and doctor accounts (lead doctor) --------------------------------------

const shapeAccount = (u) => ({
  ...u.toJSON(),
  doctorProfile: u.doctorProfile ? {
    displayName: u.doctorProfile.displayName, isLeadDoctor: u.doctorProfile.isLeadDoctor,
    licenseNo: u.doctorProfile.licenseNo, isActive: u.doctorProfile.isActive,
  } : null,
});

exports.listAccounts = asyncHandler(async (req, res) => {
  const rows = await User.findAll({
    where: { role: { [Op.in]: ['staff', 'doctor'] } },
    include: [{ model: DoctorProfile, as: 'doctorProfile' }],
    order: [['role', 'ASC'], ['name', 'ASC']],
  });
  return ok(res, rows.map(shapeAccount));
});

// POST /api/users/accounts  { role: staff|doctor, name, email, phone?, password, displayName?, licenseNo? }
exports.createAccount = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('role', ['staff', 'doctor']).string('name', { label: 'Full name', min: 2, max: 120 }).email()
    .phone('phone', { required: false }).password();
  if (req.body && req.body.role === 'doctor') {
    v.string('displayName', { label: 'Name shown to patients', required: false, max: 120 })
      .string('licenseNo', { label: 'PRC license number', required: false, max: 60 });
  }
  const data = v.done();

  if (await User.findOne({ where: { email: data.email } })) {
    throw new AppError(409, 'An account with this email address already exists. Try signing in instead.', 'EMAIL_TAKEN', { email: 'This email is already registered' });
  }
  // 1. The login (email + password) is created in Supabase Auth, already confirmed.
  const authUserId = await createConfirmedLogin({ email: data.email, password: data.password, name: data.name });
  // 2. The clinic account with its role. If this fails, the Supabase login is removed again.
  let user;
  try {
    user = await sequelize.transaction(async (transaction) => {
      const u = await User.create({ name: data.name, email: data.email, phone: data.phone, authUserId, role: data.role }, { transaction });
      if (data.role === 'doctor') {
        await DoctorProfile.create({
          userId: u.id, displayName: data.displayName || `Dr. ${data.name}`, licenseNo: data.licenseNo || null, isLeadDoctor: false,
        }, { transaction });
      }
      await audit({ actor: req.user, action: 'account.create', entity: 'User', entityId: u.id, summary: `Created ${data.role} account`, transaction });
      return u;
    });
  } catch (err) {
    await deleteLogin(authUserId);
    throw err;
  }
  const full = await User.findByPk(user.id, { include: [{ model: DoctorProfile, as: 'doctorProfile' }] });
  return created(res, shapeAccount(full), `${data.role === 'doctor' ? 'Doctor' : 'Staff'} account created`);
});

// PUT /api/users/:id/doctor-profile  { displayName, licenseNo?, isActive }  (isActive = bookable by patients)
exports.updateDoctorProfile = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user ID');
  const profile = await DoctorProfile.findOne({ where: { userId: id } });
  if (!profile) throw new AppError(404, 'We could not find this doctor.', 'NOT_FOUND');
  const v = new Validator(req.body);
  v.string('displayName', { label: 'Name shown to patients', min: 2, max: 120 })
    .string('licenseNo', { label: 'PRC license number', required: false, max: 60 })
    .boolean('isActive', { required: true });
  const data = v.done();
  if (profile.isLeadDoctor && data.isActive === false) {
    throw new AppError(409, 'The lead doctor must stay available for booking.', 'LEAD_DOCTOR');
  }
  await profile.update(data);
  await audit({ actor: req.user, action: 'doctor.profile.update', entity: 'DoctorProfile', entityId: profile.id, summary: `Doctor profile saved (bookable: ${data.isActive ? 'yes' : 'no'})` });
  return ok(res, profile, 'Doctor profile saved');
});

exports.setUserStatus = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user ID');
  const { isActive } = new Validator(req.body).boolean('isActive', { required: true }).done();

  if (id === req.user.id) throw new AppError(409, 'You cannot deactivate your own account.', 'SELF_DEACTIVATION');
  const user = await User.findByPk(id, { include: [{ model: DoctorProfile, as: 'doctorProfile' }] });
  if (!user || user.role === 'patient') throw new AppError(404, 'We could not find this account.', 'NOT_FOUND');
  if (user.doctorProfile && user.doctorProfile.isLeadDoctor) throw new AppError(409, 'The lead doctor account cannot be deactivated.', 'LEAD_DOCTOR');

  await user.update({ isActive });
  await audit({ actor: req.user, action: isActive ? 'account.activate' : 'account.deactivate', entity: 'User', entityId: id, summary: isActive ? 'Account activated' : 'Account deactivated' });
  return ok(res, shapeAccount(user), isActive ? 'Account activated' : 'Account deactivated');
});
