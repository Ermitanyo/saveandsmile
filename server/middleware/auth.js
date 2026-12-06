const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, DoctorProfile } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { can, isClinicRole } = require('../services/permissions');

const tokenFrom = (req) => {
  const cookie = req.cookies && req.cookies[config.jwt.cookieName];
  if (cookie) return cookie;
  const header = req.headers.authorization;
  return header && header.startsWith('Bearer ') ? header.slice(7) : null;
};

// Loads the account fresh from the database (so deactivated accounts lose access immediately)
// and marks the lead doctor.
async function loadUser(id) {
  const user = await User.findByPk(id, { include: [{ model: DoctorProfile, as: 'doctorProfile' }] });
  if (!user || !user.isActive) return null;
  user.isLeadDoctor = Boolean(user.role === 'doctor' && user.doctorProfile && user.doctorProfile.isLeadDoctor);
  return user;
}

// Reads the login token from the httpOnly cookie (browser) or an "Authorization: Bearer" header (Postman).
const authenticate = asyncHandler(async (req, res, next) => {
  const token = tokenFrom(req);
  if (!token) throw new AppError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch (err) {
    throw new AppError(401, 'Your session has expired. Please sign in again.', 'UNAUTHENTICATED');
  }

  const user = await loadUser(payload.sub);
  if (!user) throw new AppError(401, 'This account is no longer active. Please contact the clinic.', 'UNAUTHENTICATED');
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
    try {
      const payload = jwt.verify(token, config.jwt.secret);
      const user = await loadUser(payload.sub);
      if (user) req.user = user;
    } catch (err) {
      // ignore: treat as anonymous
    }
  }
  next();
});

module.exports = { authenticate, optionalAuthenticate, requireRole, requirePermission, isClinicRole };
