const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { sequelize, User, PatientRecord, DoctorProfile } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator } = require('../utils/validate');
const { permissionsFor } = require('../services/permissions');
const { canHoldAccount } = require('../services/ageRules');
const { manilaDate } = require('../utils/time');

const cookieOptions = () => ({
  httpOnly: true,                                   // JavaScript in the page cannot read the token
  sameSite: 'lax',                                  // not sent on cross-site POSTs
  secure: config.nodeEnv === 'production',          // HTTPS only in production
  path: '/',
});

function startSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
  res.cookie(config.jwt.cookieName, token, { ...cookieOptions(), maxAge: config.jwt.cookieMaxAgeMs });
}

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

// A real bcrypt hash used to keep login timing similar when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// Creates a patient account (18 or older) and the patient's own record. Parents and guardians
// register the same way, then add their children on the "My family" page.
exports.register = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.string('name', { label: 'Full name', min: 2, max: 120 }).email().phone().password().boolean('privacyConsent')
    .date('birthDate', { label: 'Birth date' });
  if (req.body && req.body.privacyConsent !== true) v.fail('privacyConsent', 'You must agree to the privacy notice to create an account');
  if (v.data.birthDate) {
    const age = canHoldAccount(v.data.birthDate, manilaDate(new Date()));
    if (!age.ok) v.fail('birthDate', age.message);
  }
  if (req.body && req.body.sex !== undefined && req.body.sex !== null && req.body.sex !== '') v.oneOf('sex', ['female', 'male', 'other']);
  const data = v.done();

  const exists = await User.findOne({ where: { email: data.email } });
  if (exists) throw new AppError(409, 'An account with this email address already exists. Try signing in instead.', 'EMAIL_TAKEN', { email: 'This email is already registered' });

  const passwordHash = await bcrypt.hash(data.password, 10);
  const user = await sequelize.transaction(async (transaction) => {
    const u = await User.create(
      { name: data.name, email: data.email, phone: data.phone, passwordHash, role: 'patient' },
      { transaction }
    );
    await PatientRecord.create({
      userId: u.id, fullName: data.name, phone: data.phone, email: data.email, birthDate: data.birthDate, sex: data.sex || null,
      privacyConsent: true, privacyConsentAt: new Date(), createdById: u.id,
    }, { transaction });
    return u;
  });

  startSession(res, user);
  return created(res, await sessionInfo(user), 'Account created');
});

exports.login = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.email();
  if (typeof (req.body || {}).password !== 'string' || req.body.password === '') v.fail('password', 'Password is required');
  const { email } = v.done();

  const user = await User.scope('withPassword').findOne({ where: { email } });
  const valid = await bcrypt.compare(req.body.password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !valid) throw new AppError(401, 'The email or password you entered is incorrect.', 'INVALID_CREDENTIALS');
  if (!user.isActive) throw new AppError(403, 'This account has been deactivated. Please contact the clinic.', 'ACCOUNT_DISABLED');

  startSession(res, user);
  return ok(res, await sessionInfo(user), 'Logged in');
});

exports.logout = (req, res) => {
  res.clearCookie(config.jwt.cookieName, cookieOptions());
  return ok(res, null, 'Logged out');
};

exports.me = asyncHandler(async (req, res) => ok(res, await sessionInfo(req.user)));
exports.sessionInfo = sessionInfo;
