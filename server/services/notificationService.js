const { Notification, PatientRecord, Guardianship } = require('../models');
const { manilaDate, manilaTime } = require('../utils/time');

const fmtWhen = (startAt) => {
  const d = new Date(startAt);
  return `${manilaDate(d)} at ${manilaTime(d)}`;
};

function messageFor(status, appointment, serviceName, extra = {}) {
  const who = extra.patientName ? ` for ${extra.patientName}` : '';
  const what = `${serviceName}${who} on ${fmtWhen(appointment.startAt)}`;
  const reason = extra.reason ? `: ${extra.reason}` : '.';
  switch (status) {
    case 'pending': return extra.awaitingPayment
      ? `Your booking${who} (${serviceName}, ${fmtWhen(appointment.startAt)}) is on hold. Pay the reservation fee to confirm it.`
      : `Your appointment request for ${what} was received. The clinic will confirm it soon.`;
    case 'confirmed': return `The appointment for ${what} is confirmed.`;
    case 'rescheduled': return `The appointment was moved: ${what}.`;
    case 'completed': return `The appointment for ${what} was completed. Thank you for visiting Save & Smile!`;
    case 'no_show': return `The appointment for ${what} was marked as a no-show.`;
    case 'expired': return `The unpaid booking for ${what} expired and the time was released.`;
    case 'paid': return `We received the reservation fee for ${what}.`;
    case 'cancelled': return extra.declined
      ? `The appointment request for ${what} could not be accepted${reason}`
      : `The appointment for ${what} was cancelled${reason}`;
    default: return `The appointment for ${what} was updated.`;
  }
}

// Login accounts that should hear about a patient record: the patient's own account (adults)
// and every active guardian account.
async function recipientsFor(patientRecordId, transaction) {
  const opts = transaction ? { transaction } : {};
  const [record, links] = await Promise.all([
    PatientRecord.findByPk(patientRecordId, { attributes: ['id', 'userId', 'fullName'], ...opts }),
    Guardianship.findAll({ where: { patientRecordId, active: true }, attributes: ['accountUserId'], ...opts }),
  ]);
  const ids = new Set(links.map((l) => l.accountUserId));
  if (record && record.userId) ids.add(record.userId);
  return { userIds: [...ids], record };
}

async function notifyPatient({ appointment, serviceName, status, extra = {}, transaction }) {
  const { userIds, record } = await recipientsFor(appointment.patientRecordId, transaction);
  if (userIds.length === 0) return []; // walk-in without any account: nobody to notify in the app
  // Name the patient when a guardian (not the patient) receives the message.
  const named = record && userIds.some((id) => id !== record.userId);
  const message = messageFor(status, appointment, serviceName, { ...extra, patientName: named ? record.fullName : null });
  return Notification.bulkCreate(
    userIds.map((userId) => ({ userId, appointmentId: appointment.id, message })),
    transaction ? { transaction } : {}
  );
}

module.exports = { notifyPatient, messageFor, recipientsFor };
