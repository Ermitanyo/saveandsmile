// "Your appointment is tomorrow" reminders (in-app + email). Runs every 10 minutes (server.js).
const { Op } = require('sequelize');
const { Appointment, Service } = require('../models');
const { isReminderDue } = require('./emailTemplates');
const { notifyPatient } = require('./notificationService');

async function sendDueReminders(now = new Date()) {
  const due = await Appointment.findAll({
    where: {
      status: { [Op.in]: ['confirmed', 'rescheduled'] },
      reminderSentAt: null,
      startAt: { [Op.gt]: new Date(now.getTime() + 120 * 60000), [Op.lte]: new Date(now.getTime() + 24 * 3600000) },
    },
    include: [{ model: Service, as: 'service', attributes: ['name'] }],
    limit: 100,
  });
  let sent = 0;
  for (const appt of due) {
    if (!isReminderDue({ status: appt.status, startAt: appt.startAt, reminderSentAt: appt.reminderSentAt, now })) continue;
    // Claim it first, so two servers (or two runs) never send the same reminder twice.
    const [claimed] = await Appointment.update({ reminderSentAt: now }, { where: { id: appt.id, reminderSentAt: null } });
    if (claimed !== 1) continue;
    await notifyPatient({ appointment: appt, serviceName: appt.service.name, status: 'reminder' });
    sent += 1;
  }
  return sent;
}

module.exports = { sendDueReminders };
