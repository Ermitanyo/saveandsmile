const config = require('./config');
const app = require('./app');
const { sequelize } = require('./models');
const { expireHolds } = require('./services/paymentService');
const { sendDueReminders } = require('./services/reminderService');
const { markMissedVisits } = require('./services/noShowService');
const { emailConfigured } = require('./services/emailService');

async function start() {
  const missing = [];
  if (!config.db.name) missing.push('DB_NAME');
  if (!config.db.user) missing.push('DB_USER');
  if (!config.db.password) missing.push('DB_PASSWORD');
  if (!config.jwt.secret || config.jwt.secret.length < 32) missing.push('JWT_SECRET (at least 32 characters)');
  if (!config.supabase.url) missing.push('SUPABASE_URL (Supabase Dashboard > Project Settings > API)');
  if (missing.length) {
    console.error(`Missing or invalid settings in .env: ${missing.join(', ')}`);
    process.exit(1);
  }

  try {
    await sequelize.authenticate();
    console.log('Connected to PostgreSQL.');

    // The tables are created by "npm run db:setup". Fail early with a clear hint if that was skipped.
    const tables = await sequelize.getQueryInterface().showAllTables();
    if (!tables.includes('Appointments') || !tables.includes('Users')) {
      console.error('Database tables not found. Run "npm run db:setup" in the server folder first.');
      process.exit(1);
    }
  } catch (err) {
    // Keep running: every request that needs the database answers 503 "temporarily unavailable"
    // (see middleware/errorHandler.js) and the app recovers by itself once the database is back.
    console.warn('WARNING: cannot reach the database right now:', err.message);
    console.warn('The API will start anyway and reply "temporarily unavailable" until the database answers.');
  }

  app.listen(config.port, () => console.log(`API running at http://localhost:${config.port}/api`));
  console.log(config.xendit.secretKey
    ? `Online payments: Xendit ${config.xendit.secretKey.includes('production') ? 'LIVE' : 'test'} mode.`
    : 'Online payments: off (no XENDIT_SECRET_KEY). Staff can still record payments.');

  console.log(emailConfigured()
    ? `Appointment emails: on (Resend, from ${config.email.from}).`
    : 'Appointment emails: off (no RESEND_API_KEY / EMAIL_FROM). In-app notifications still work.');

  // Every 10 minutes: "your appointment is tomorrow" reminders.
  setInterval(() => {
    sendDueReminders().catch((err) => console.warn('[reminders] skipped:', err.message));
  }, 10 * 60 * 1000);

  // Every minute: release unpaid online bookings whose 15-minute hold is over.
  setInterval(() => {
    expireHolds().catch((err) => console.warn('[payments] hold sweep skipped:', err.message));
  }, 60 * 1000);

  // Every 5 minutes: after closing time, visits nobody checked in become no-shows.
  setInterval(() => {
    markMissedVisits().catch((err) => console.warn('[no-show] sweep skipped:', err.message));
  }, 5 * 60 * 1000);
}

start();
