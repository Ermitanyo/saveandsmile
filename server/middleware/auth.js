const { sequelize, User, DoctorProfile, PatientRecord } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { can, isClinicRole } = require('../services/permissions');
const { verifyAccessToken, loginInfo } = require('../services/supabaseAuth');
const { ownRecordFromSignup, relinkDecision } = require('../services/accountRules');
const { audit } = require('../services/auditService');
const { manilaDate } = require('../utils/time');

// The browser sends the Supabase access token as "Authorization: Bearer <token>".
const tokenFrom = (req) => {
  const header = req.headers.authorization;
  return header && header.startsWith('Bearer ') ? header.slice(7) : null;
};

const withDoctor = { include: [{ model: DoctorProfile, as: 'doctorProfile' }] };

/**
 * First sign-in of a new patient (after confirming their email with Supabase): create their
 * account here, and their own patient record from the form they filled in at sign-up.
 * Clinic accounts (staff, doctors) are never created this way: the lead doctor creates them.
 */
async function createPatientAccount(claims) {
  const meta = claims.user_metadata || {};
  const email = String(claims.email || '').toLowerCase();
  if (!email) throw new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  const existing = await User.findOne({ where: { email } });
  if (existing) return relinkAccount(existing, claims);
  const record = ownRecordFromSignup(meta, manilaDate(new Date()));
  try {
    return await sequelize.transaction(async (transaction) => {
      const user = await User.create({
        authUserId: claims.sub, email, role: 'patient',
        name: String(meta.name || email.split('@')[0]).slice(0, 120), phone: meta.phone || null,
      }, { transaction });
      if (record) {
        await PatientRecord.create({ ...record, userId: user.id, email, privacyConsentAt: new Date(), createdById: user.id }, { transaction });
      }
      await audit({ actor: user, action: 'account.register', entity: 'User', entityId: user.id, summary: 'Patient account created (Supabase sign-up)', transaction });
      return user;
    });
  } catch (err) {
    // Two requests on the very first sign-in can race: the second one finds the first one's row.
    if (err.name === 'SequelizeUniqueConstraintError') return User.findOne({ where: { authUserId: claims.sub } });
    throw err;
  }
}

/**
 * The email already has an app account. Usually the person's old login was deleted in Supabase and they
 * signed up again with the same email: give them their account back (with their patient record and family)
 * instead of a dead end. The rules are in relinkDecision (services/accountRules.js).
 */
async function relinkAccount(account, claims) {
  const old = account.authUserId ? await loginInfo(account.authUserId) : { exists: false };
  const oldLogin = !account.authUserId ? 'none' : old === null ? 'unknown' : old.exists ? 'exists' : 'gone';
  const fresh = await loginInfo(claims.sub);
  const decision = relinkDecision({ account, oldLogin, newEmailConfirmed: Boolean(fresh && fresh.emailConfirmed) });
  if (!decision.ok) throw new AppError(409, decision.message, decision.code);
  await sequelize.transaction(async (transaction) => {
    await account.update({ authUserId: claims.sub }, { transaction });
    await audit({ actor: account, action: 'account.relink', entity: 'User', entityId: account.id, summary: 'Signed up again with the same confirmed email; linked to the new login', transaction });
  });
  return account;
}

/** The app account for a verified Supabase login, loaded fresh (deactivation applies at once). */
async function userForClaims(claims) {
  let user = await User.findOne({ where: { authUserId: claims.sub }, ...withDoctor });
  if (!user) {
    await createPatientAccount(claims);
    user = await User.findOne({ where: { authUserId: claims.sub }, ...withDoctor });
  }
  if (!user || !user.isActive) return null;
  // Keep the email in step if the person changed it in Supabase.
  const email = String(claims.email || '').toLowerCase();
  if (email && email !== user.email) await user.update({ email }).catch(() => {});
  user.isLeadDoctor = Boolean(user.role === 'doctor' && user.doctorProfile && user.doctorProfile.isLeadDoctor);
  return user;
}

const authenticate = asyncHandler(async (req, res, next) => {
  const token = tokenFrom(req);
  if (!token) throw new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  const claims = await verifyAccessToken(token);
  if (!claims) throw new AppError(401, 'Your session has expired. Please sign in again.', 'UNAUTHENTICATED');
  const user = await userForClaims(claims);
  if (!user) throw new AppError(401, 'This account has been deactivated. Please contact the clinic.', 'ACCOUNT_DISABLED');
  req.user = user;
  next();
});

// Usage: router.get('/x', authenticate, requireRole('staff', 'doctor'), handler)
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError(403, 'You do not have permission to do this.', 'FORBIDDEN'));
  }
  return next();
};

// Usage: router.put('/x', authenticate, requirePermission('services.manage'), handler)
// The permission matrix lives in services/permissions.js.
const requirePermission = (action) => (req, res, next) => {
  if (!req.user || !can(req.user, action)) {
    return next(new AppError(403, 'You do not have permission to do this.', 'FORBIDDEN'));
  }
  return next();
};

// For public routes that behave differently for logged-in clinic users (e.g. availability).
// A missing or bad token simply means "anonymous", never an error.
const optionalAuthenticate = asyncHandler(async (req, res, next) => {
  const token = tokenFrom(req);
  if (token) {
    const claims = await verifyAccessToken(token);
    if (claims) {
      const user = await User.findOne({ where: { authUserId: claims.sub }, ...withDoctor });
      if (user && user.isActive) {
        user.isLeadDoctor = Boolean(user.role === 'doctor' && user.doctorProfile && user.doctorProfile.isLeadDoctor);
        req.user = user;
      }
    }
  }
  next();
});

module.exports = { authenticate, optionalAuthenticate, requireRole, requirePermission, isClinicRole };
