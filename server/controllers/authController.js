const { sequelize, PatientRecord, DoctorProfile } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { permissionsFor } = require('../services/permissions');
const { ownRecordFromForm } = require('../services/accountRules');
const { audit } = require('../services/auditService');
const { manilaDate } = require('../utils/time');

// Signing up, signing in, confirming the email and resetting the password all happen in the
// browser with Supabase Auth (see client/src/lib/supabase.js). This API only answers "who am I?".

// What the frontend needs to know about the logged-in person.
async function sessionInfo(user) {
  const doctorProfile = user.role === 'doctor'
    ? (user.doctorProfile || await DoctorProfile.findOne({ where: { userId: user.id } }))
    : null;
  const isLeadDoctor = Boolean(doctorProfile && doctorProfile.isLeadDoctor);
  const ctx = { role: user.role, isLeadDoctor };
  const ownRecord = user.role === 'patient' ? await PatientRecord.findOne({ where: { userId: user.id } }) : null;
  return {
    user: { ...user.toJSON(), doctorProfile: undefined, isLeadDoctor, displayName: doctorProfile ? doctorProfile.displayName : user.name },
    permissions: permissionsFor(ctx),
    ownRecord,
  };
}

// POST /api/auth/patient-form  { name, phone, birthDate, sex?, privacyConsent }
// A signed-in patient whose own record was not created at sign-up (form incomplete) fills it in here.
// This is the only way a patient record is created by a patient for themselves; family members are
// added from "My family", and walk-ins are registered by staff.
exports.completePatientForm = asyncHandler(async (req, res) => {
  if (req.user.role !== 'patient') throw new AppError(403, 'Only patient accounts have a patient form.', 'FORBIDDEN');
  if (await PatientRecord.findOne({ where: { userId: req.user.id } })) {
    throw new AppError(409, 'Your patient form is already on file. You can update it on My profile.', 'ALREADY_DONE');
  }
  const record = ownRecordFromForm(req.body, manilaDate(new Date()));
  await sequelize.transaction(async (transaction) => {
    await req.user.update({ name: record.fullName, phone: record.phone }, { transaction });
    const r = await PatientRecord.create({
      ...record, userId: req.user.id, email: req.user.email, privacyConsentAt: new Date(), createdById: req.user.id,
    }, { transaction });
    await audit({ actor: req.user, action: 'patient.self_register', entity: 'PatientRecord', entityId: r.id, summary: 'Patient completed own patient form', transaction });
  });
  return created(res, await sessionInfo(req.user), 'Patient form saved');
});

exports.me = asyncHandler(async (req, res) => ok(res, await sessionInfo(req.user)));
exports.sessionInfo = sessionInfo;
