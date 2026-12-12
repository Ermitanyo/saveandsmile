const config = require('../config');
const { Notification, PatientRecord, Guardianship, User, DoctorProfile } = require('../models');
const { manilaDate, manilaTime } = require('../utils/time');
const { appointmentEmail } = require('./emailTemplates');
const { sendEmail } = require('./emailService');

// "Thu, Dec 10, 2026" and "10:00 AM" in Philippine time, for emails.
const dateText = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: config.clinic.timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const timeText = (d) => new Date(d).toLocaleTimeString('en-US', { timeZone: config.clinic.timeZone, hour: 'numeric', minute: '2-digit' });

// "Wed, Dec 16, 2026 at 11:00 AM" (Philippine time).
const fmtWhen = (startAt) => `${dateText(startAt)} at ${timeText(startAt)}`;

// In-app messages, written to the person reading them ("you", "your"). A guardian reads the
// patient's name: "your appointment for Mia".
function messageFor(status, appointment, serviceName, extra = {}) {
  const forWhom = extra.patientName ? ` for ${extra.patientName}` : '';
  const appt = `your ${serviceName} appointment${forWhom}`;
  const when = fmtWhen(appointment.startAt);
  const reason = extra.reason ? ` Reason: ${extra.reason}${/[.!?]$/.test(extra.reason) ? '' : '.'}` : '';
  switch (status) {
    case 'pending': return extra.awaitingPayment
      ? `You booked ${serviceName}${forWhom} on ${when}. Pay the deposit to confirm it; the time is held for you until then.`
      : `You requested ${serviceName}${forWhom} on ${when}. The clinic will confirm it soon.`;
    case 'confirmed': return `Your ${serviceName} appointment${forWhom} on ${when} is confirmed. See you then!`;
    case 'rescheduled': return `Your ${serviceName} appointment${forWhom} has been moved to ${when}.`;
    case 'completed': return `You completed ${appt} on ${when}. Thank you for visiting Save & Smile!`;
    case 'no_show': return `You missed ${appt} on ${when}. Please contact the clinic if this is a mistake.`;
    case 'expired': return `Your booking for ${serviceName}${forWhom} on ${when} has expired because the deposit was not paid. You can book again anytime.`;
    case 'paid': return `You have paid the deposit for ${serviceName}${forWhom} on ${when}. Thank you!`;
    case 'reminder': return `Reminder: you have ${serviceName}${forWhom} on ${when}. Show your check-in QR code at the front desk.`;
    case 'cancelled': return extra.declined
      ? `Sorry, the clinic could not accept your request for ${serviceName}${forWhom} on ${when}.${reason}`
      : `Your ${serviceName} appointment${forWhom} on ${when} has been cancelled.${reason}${extra.refund ? ' Your deposit will be refunded.' : ''}`;
    default: return `Your ${serviceName} appointment${forWhom} on ${when} has been updated.`;
  }
}

// Login accounts that should hear about a patient record: the patient's own account (adults)
// and every active guardian account.
async function recipientsFor(patientRecordId, transaction) {
  const opts = transaction ? { transaction } : {};
  const [record, links] = await Promise.all([
    PatientRecord.findByPk(patientRecordId, { attributes: ['id', 'userId', 'fullName', 'email'], ...opts }),
    Guardianship.findAll({ where: { patientRecordId, active: true }, attributes: ['accountUserId'], ...opts }),
  ]);
  const ids = new Set(links.map((l) => l.accountUserId));
  if (record && record.userId) ids.add(record.userId);
  return { userIds: [...ids], record };
}

// Emails the same news to the account holders (the patient, or the guardians of a minor).
// A walk-in without an account gets the email only if staff saved an email address on the record.
async function emailPatient({ appointment, serviceName, status, extra, userIds, record }) {
  const users = userIds.length ? await User.findAll({ where: { id: userIds, isActive: true }, attributes: ['id', 'email'] }) : [];
  const to = users.map((u) => ({ email: u.email, isPatient: record && u.id === record.userId }));
  if (to.length === 0 && record && record.email) to.push({ email: record.email, isPatient: true });
  if (to.length === 0) return;
  const doctor = await DoctorProfile.findOne({ where: { userId: appointment.doctorId }, attributes: ['displayName'] });
  for (const r of to) {
    const mail = appointmentEmail(status, {
      patientName: r.isPatient ? null : record.fullName, // guardians are told who the visit is for
      serviceName, doctorName: doctor ? doctor.displayName : null,
      dateText: dateText(appointment.startAt), timeText: timeText(appointment.startAt),
      awaitingPayment: Boolean(extra.awaitingPayment),
      holdUntilText: appointment.holdExpiresAt ? timeText(appointment.holdExpiresAt) : '',
      declined: Boolean(extra.declined), refund: Boolean(extra.refund), reason: extra.reason || '', appUrl: config.appUrl,
    });
    if (mail) await sendEmail({ to: r.email, ...mail });
  }
}

async function notifyPatient({ appointment, serviceName, status, extra = {}, transaction }) {
  const { userIds, record } = await recipientsFor(appointment.patientRecordId, transaction);
  let rows = [];
  if (userIds.length > 0) {
    // Name the patient when a guardian (not the patient) receives the message.
    const named = record && userIds.some((id) => id !== record.userId);
    const message = messageFor(status, appointment, serviceName, { ...extra, patientName: named ? record.fullName : null });
    rows = await Notification.bulkCreate(
      userIds.map((userId) => ({ userId, appointmentId: appointment.id, message })),
      transaction ? { transaction } : {}
    );
  }
  // Email only after the change is really saved (never for a booking that was rolled back),
  // and without making the person wait for the email service.
  const send = () => {
    emailPatient({ appointment, serviceName, status, extra, userIds, record })
      .catch((err) => console.warn('[email] appointment email skipped:', err.message));
  };
  if (transaction) transaction.afterCommit(send); else send();
  return rows;
}

module.exports = { notifyPatient, messageFor, recipientsFor };
