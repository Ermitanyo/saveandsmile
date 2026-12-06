// Appointment emails: subject + HTML + plain text. Pure functions (no network), tested in
// tests/email.test.js. Every value from the database is HTML-escaped before it goes into HTML.

const CLINIC = 'Save & Smile Dental Centre';
const BRAND = '#7a1890';

const esc = (v) => String(v === null || v === undefined ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** What each status email says. `d` = the appointment details (see appointmentEmail). */
function contentFor(status, d) {
  const who = d.patientName ? ` for ${d.patientName}` : '';
  switch (status) {
    case 'pending':
      return d.awaitingPayment
        ? { subject: `Booking on hold: pay the deposit to confirm (${d.dateText})`, heading: 'Almost done: pay the deposit',
          lines: [`We are holding this time${who} until ${d.holdUntilText}. Pay the deposit in the app (My appointments, "Continue payment") to confirm it; if it is not paid in time, the time is released.`] }
        : { subject: `Booking received: waiting for clinic approval (${d.dateText})`, heading: 'We received your booking',
          lines: [`Thank you! Your appointment request${who} is waiting for the clinic's approval. We will email you as soon as it is confirmed.`] };
    case 'confirmed':
      return { subject: `Appointment confirmed: ${d.dateText} at ${d.timeText}`, heading: 'Your appointment is confirmed',
        lines: [`See you soon! The appointment${who} is confirmed.`, 'When you arrive, show the check-in QR code from My appointments at the front desk. Your deposit is deducted from the treatment bill.'] };
    case 'rescheduled':
      return { subject: `Appointment moved to ${d.dateText} at ${d.timeText}`, heading: 'Your appointment was rescheduled',
        lines: [`The appointment${who} has a new date and time (below).`, 'If the new time does not work for you, please contact the clinic.'] };
    case 'cancelled':
      return d.declined
        ? { subject: `Booking not accepted (${d.dateText})`, heading: 'We could not accept this booking',
          lines: [`Sorry, the clinic could not accept the appointment request${who}${d.reason ? `: ${d.reason}` : '.'}`, 'You can book another time in the app.'] }
        : { subject: `Appointment cancelled (${d.dateText})`, heading: 'Your appointment was cancelled',
          lines: [`The appointment${who} was cancelled${d.reason ? `: ${d.reason}` : '.'}`,
            ...(d.refund ? ['We are sorry for the trouble. If you paid a deposit, the clinic will refund it in full.'] : []),
            'You can book a new time in the app whenever you are ready.'] };
    case 'expired':
      return { subject: `Booking released: deposit not paid (${d.dateText})`, heading: 'Your booking was released',
        lines: [`The deposit${who} was not paid in time, so the time was released for other patients. You can book again in the app.`] };
    case 'reminder':
      return { subject: `Reminder: dental appointment ${d.dateText} at ${d.timeText}`, heading: 'See you soon',
        lines: [`This is a reminder of the appointment${who}.`, 'Please arrive 10 minutes early and show your check-in QR code from My appointments. We wait 15 minutes after your time; after that the visit may be marked as missed. If you cannot come, please call the clinic.'] };
    default:
      return null; // no email for this status (in-app notification only)
  }
}

/**
 * d: { patientName (only when a guardian receives it), serviceName, doctorName, dateText, timeText,
 *      awaitingPayment, holdUntilText, declined, refund, reason, appUrl }
 * Returns { subject, html, text } or null when this status has no email.
 */
function appointmentEmail(status, d) {
  const c = contentFor(status, d);
  if (!c) return null;
  const link = `${d.appUrl}/dashboard`;
  const details = [
    ['Service', d.serviceName],
    ...(d.patientName ? [['Patient', d.patientName]] : []),
    ['Date', d.dateText],
    ['Time', d.timeText],
    ...(d.doctorName ? [['Dentist', d.doctorName]] : []),
  ];
  const text = [
    c.heading, '', ...c.lines, '',
    ...details.map(([k, v]) => `${k}: ${v}`), '',
    `My appointments: ${link}`, '', CLINIC,
  ].join('\n');
  const html = emailLayout({ heading: c.heading, lines: c.lines, details, buttonText: 'Open My appointments', buttonUrl: link });
  return { subject: c.subject, html, text };
}

/**
 * The clinic's email design, shared by appointment emails and the Supabase sign-in emails
 * (scripts/buildAuthEmails.js), so every email from the clinic looks the same.
 * { heading, lines[], details?: [[label, value]], buttonText, buttonUrl, afterButton?: lines[], footer? }
 */
function emailLayout({ heading, lines, details = [], buttonText, buttonUrl, afterButton = [], footer }) {
  const foot = footer || `You receive this because you have an account with ${CLINIC}. Please do not reply with medical questions; call the clinic instead.`;
  return `<!doctype html><html><body style="margin:0;background:#faf7fc;font-family:Arial,Helvetica,sans-serif;color:#3a0c47">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #eee2f3">
<tr><td style="background:${BRAND};color:#ffffff;padding:18px 24px;font-size:18px;font-weight:bold">${esc(CLINIC)}</td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(heading)}</h1>
${lines.map((l) => `<p style="margin:0 0 10px;line-height:1.5">${esc(l)}</p>`).join('')}
${details.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0;width:100%;background:#faf7fc;border-radius:10px">
${details.map(([k, v]) => `<tr><td style="padding:8px 14px;color:#7b6a85;width:90px">${esc(k)}</td><td style="padding:8px 14px;font-weight:bold">${esc(v)}</td></tr>`).join('')}
</table>` : ''}
${buttonText ? `<a href="${esc(buttonUrl)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold;margin-top:6px">${esc(buttonText)}</a>` : ''}
${afterButton.map((l) => `<p style="margin:14px 0 0;line-height:1.5;color:#7b6a85;font-size:13px">${esc(l)}</p>`).join('')}
</td></tr>
<tr><td style="padding:14px 24px;color:#7b6a85;font-size:12px;border-top:1px solid #eee2f3">${esc(foot)}</td></tr>
</table></td></tr></table></body></html>`;
}

/**
 * Reminder rule: an active appointment starting within the next 24 hours (but not in the next
 * 2 hours) that has not had its reminder yet.
 */
function isReminderDue({ status, startAt, reminderSentAt, now }) {
  if (reminderSentAt) return false;
  if (!['confirmed', 'rescheduled'].includes(status)) return false;
  const minutesAway = (new Date(startAt).getTime() - now.getTime()) / 60000;
  return minutesAway > 120 && minutesAway <= 24 * 60;
}

module.exports = { appointmentEmail, emailLayout, isReminderDue, esc, CLINIC };
