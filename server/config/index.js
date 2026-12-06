const path = require('path');

// The single .env file lives in the project root (one level above /server).
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    name: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true',
    sslCa: process.env.DB_SSL_CA || null,
  },
  // Logins are handled by Supabase Auth. The browser signs in with Supabase and sends its access
  // token to this API, which checks it with the project's PUBLIC signing key (no secret needed).
  // The secret key is only used by the server to create staff/doctor/demo accounts.
  supabase: {
    url: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
    secretKey: process.env.SUPABASE_SECRET_KEY || '',
  },
  // Our own secret, used to sign the check-in QR codes (at least 32 random characters).
  jwt: {
    secret: process.env.JWT_SECRET,
  },
  // Public address of the web app (links in emails, Xendit "back to the app" links).
  appUrl: (process.env.APP_PUBLIC_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  // Appointment emails through Resend (https://resend.com). Leave RESEND_API_KEY empty to turn
  // emails off: the in-app notifications still work. EMAIL_FROM must use a domain verified in Resend.
  email: {
    resendKey: process.env.RESEND_API_KEY || '',
    from: process.env.EMAIL_FROM || '',
    replyTo: process.env.EMAIL_REPLY_TO || '',
  },
  // Clinic is in the Philippines: UTC+8 all year (no daylight saving time).
  clinic: {
    timeZone: 'Asia/Manila',
    utcOffset: '+08:00',
  },
  // Xendit (online booking-fee payments). Use the TEST secret key while developing. Leave it empty
  // to turn online payment off: bookings then wait for the clinic and staff record payments by hand.
  xendit: {
    secretKey: process.env.XENDIT_SECRET_KEY || '',
    // Xendit Dashboard > Settings > Webhooks: the "verification token" sent with every webhook
    webhookToken: process.env.XENDIT_WEBHOOK_TOKEN || '',
    // Optional: limit the payment channels on Xendit's page (comma-separated Xendit channel codes).
    // Empty = every channel enabled on the Xendit account.
    channels: (process.env.XENDIT_CHANNELS || '').split(',').map((m) => m.trim()).filter(Boolean),
    // Where Xendit sends the patient back after paying (the React app's public address, https only)
    publicUrl: (process.env.APP_PUBLIC_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  },
};
