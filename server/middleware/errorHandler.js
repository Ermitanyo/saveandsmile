const crypto = require('crypto');
const AppError = require('../utils/AppError');

const notFound = (req, res, next) => {
  next(new AppError(404, 'The page or action you requested does not exist.', 'ROUTE_NOT_FOUND'));
};

// Sequelize wraps "cannot reach / log in to the database" problems in these error types.
const DB_DOWN_ERRORS = [
  'SequelizeConnectionError', 'SequelizeConnectionRefusedError', 'SequelizeConnectionTimedOutError',
  'SequelizeConnectionAcquireTimeoutError', 'SequelizeHostNotFoundError', 'SequelizeHostNotReachableError',
  'SequelizeAccessDeniedError', 'SequelizeInvalidConnectionError',
];

// Friendly text for "this value is already used", by column name.
const DUPLICATE_MESSAGES = {
  email: 'An account with this email address already exists. Try signing in instead.',
  name: 'This name is already in use. Please choose a different one.',
  date: 'This date is already on the list.',
};

const send = (res, status, code, message, extra = {}) => res.status(status).json({ success: false, message, code, ...extra });

// Last stop for every error. Never sends stack traces or database details to the browser.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err instanceof AppError) return send(res, err.status, err.code, err.message, { errors: err.errors });

  if (err.type === 'entity.parse.failed') {
    return send(res, 400, 'INVALID_JSON', 'We could not read the information sent. Please refresh the page and try again.');
  }
  if (err.type === 'entity.too.large') {
    return send(res, 413, 'PAYLOAD_TOO_LARGE', 'The information sent is too large. Please shorten it and try again.');
  }
  if (err.name === 'SequelizeValidationError') {
    return send(res, 400, 'VALIDATION_ERROR', 'Some details are not valid. Please check the form and try again.', { errors: err.errors.map((e) => e.message) });
  }
  if (err.name === 'SequelizeUniqueConstraintError') {
    const field = Object.keys(err.fields || {}).find((f) => DUPLICATE_MESSAGES[f]);
    return send(res, 409, 'DUPLICATE', DUPLICATE_MESSAGES[field] || 'This record already exists.');
  }
  if (err.name === 'SequelizeExclusionConstraintError' || (err.parent && err.parent.code === '23P01')) {
    return send(res, 409, 'SLOT_UNAVAILABLE', 'Sorry, that time was just booked by someone else. Please choose another time.');
  }
  if (DB_DOWN_ERRORS.includes(err.name)) {
    // The database is unreachable (network problem, Supabase down, wrong .env settings).
    console.error(`[db-unavailable] ${req.method} ${req.originalUrl}: ${err.name}: ${err.message}`);
    return send(res, 503, 'SERVICE_UNAVAILABLE',
      'Our booking system is temporarily unavailable. Please try again in a few minutes. If it keeps happening, call the clinic.');
  }

  // Unexpected: log it on the server only (no request bodies, no passwords) with a short reference
  // the user can quote, so the team can find the matching log line.
  const ref = crypto.randomBytes(4).toString('hex').toUpperCase();
  console.error(`[error ${ref}] ${req.method} ${req.originalUrl}:`, err.message);
  if (process.env.NODE_ENV !== 'production') console.error(err.stack);
  return send(res, 500, 'SERVER_ERROR',
    `Something went wrong on our side. Please try again. If it keeps happening, contact the clinic and mention reference ${ref}.`,
    { reference: ref });
};

module.exports = { notFound, errorHandler };
