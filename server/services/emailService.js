// Sends emails through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email).
// Emails are "best effort": a failed email is logged, never shown to the user as an error, and
// never undoes a booking.
const config = require('../config');

const emailConfigured = () => Boolean(config.email.resendKey && config.email.from);

// "juan@example.com" -> "ju***@example.com" (logs never contain full addresses)
const mask = (email) => String(email).replace(/^(.{0,2}).*(@.*)$/, '$1***$2');

// Reserved test domains (the demo accounts use @saveandsmile.test): never really sent, so test
// runs do not bounce and hurt the clinic's sending reputation.
const isTestAddress = (email) => /\.(test|example|invalid|localhost)$/i.test(String(email).trim());

async function sendEmail({ to, subject, html, text }) {
  if (!to) return { sent: false };
  if (isTestAddress(to)) {
    console.log(`[email skipped: test address] "${subject}" -> ${mask(to)}`);
    return { sent: false };
  }
  if (!emailConfigured()) {
    console.log(`[email off] "${subject}" -> ${mask(to)}`);
    return { sent: false };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.email.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: config.email.from, to: [to], subject, html, text,
        ...(config.email.replyTo ? { reply_to: config.email.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      console.warn(`[email] Resend refused "${subject}" -> ${mask(to)}: ${res.status} ${json.name || ''} ${json.message || ''}`);
      return { sent: false };
    }
    return { sent: true };
  } catch (err) {
    console.warn(`[email] could not reach Resend for ${mask(to)}: ${err.message}`);
    return { sent: false };
  }
}

module.exports = { sendEmail, emailConfigured, mask, isTestAddress };
