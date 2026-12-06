const { Op } = require('sequelize');
const { sequelize, Appointment, Service, ClinicSchedule } = require('../models');
const { getSettings } = require('./settingsService');
const { autoNoShowDue } = require('./statusRules');
const { notifyPatient } = require('./notificationService');
const { audit } = require('./auditService');
const { manilaDate, dayOfWeek, toInstant, addDays } = require('../utils/time');

// When does the clinic close on this date? (Closed days count as midnight, the end of the day.)
function closingTime(date, schedules) {
  const day = schedules.find((s) => s.dayOfWeek === dayOfWeek(date));
  if (!day || !day.isOpen || !day.closeTime) return toInstant(addDays(date, 1), '00:00');
  return toInstant(date, String(day.closeTime).slice(0, 5));
}

/**
 * Closing-time sweep (runs every few minutes from server.js). Any confirmed / rescheduled visit
 * that nobody checked in, cancelled or marked is recorded as a no-show once the clinic has
 * closed for that day. The lead doctor can undo it within 24 hours (statusRules).
 */
async function markMissedVisits(now = new Date()) {
  const settings = await getSettings();
  const graceAgo = new Date(now.getTime() - settings.graceMinutes * 60000);
  const candidates = await Appointment.findAll({
    where: { status: { [Op.in]: ['confirmed', 'rescheduled'] }, startAt: { [Op.lte]: graceAgo } },
    include: [{ model: Service, as: 'service', attributes: ['name'] }],
    limit: 100,
  });
  if (candidates.length === 0) return 0;
  const schedules = await ClinicSchedule.findAll();

  let marked = 0;
  for (const appt of candidates) {
    const closingAt = closingTime(manilaDate(new Date(appt.startAt)), schedules);
    if (!autoNoShowDue({ appointment: appt, settings, now, closingAt })) continue;
    const changed = await sequelize.transaction(async (transaction) => {
      const fresh = await Appointment.findByPk(appt.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!['confirmed', 'rescheduled'].includes(fresh.status)) return false; // someone acted meanwhile
      await fresh.update({ status: 'no_show', noShowAt: now, noShowBy: 'system' }, { transaction });
      await audit({ actor: null, action: 'appointment.no_show_auto', entity: 'Appointment', entityId: appt.id, summary: 'Not checked in by closing time', transaction });
      return true;
    });
    if (!changed) continue;
    marked += 1;
    await notifyPatient({ appointment: appt, serviceName: appt.service.name, status: 'no_show' });
  }
  if (marked) console.log(`[no-show] ${marked} missed visit(s) recorded at closing time`);
  return marked;
}

module.exports = { markMissedVisits, closingTime };
