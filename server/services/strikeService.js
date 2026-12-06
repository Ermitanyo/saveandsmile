const { Op } = require('sequelize');
const { Appointment, PatientRecord, Payment } = require('../models');
const { strikeSummary } = require('./statusRules');

/**
 * Strike summaries for several patient records at once:
 * Map(recordId -> { strikes, recent, warning, paused }). See statusRules.strikeSummary.
 */
async function strikesFor(recordIds, { now = new Date(), transaction } = {}) {
  const ids = [...new Set(recordIds)].filter(Boolean);
  const result = new Map();
  if (ids.length === 0) return result;
  const since = new Date(now.getTime() - 365 * 24 * 3600000);
  const [missed, records] = await Promise.all([
    Appointment.findAll({
      where: { patientRecordId: { [Op.in]: ids }, status: 'no_show', startAt: { [Op.gte]: since } },
      attributes: ['patientRecordId', 'status', 'startAt', 'strikeWaived'],
      transaction,
    }),
    PatientRecord.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'onlineBookingOverride'], transaction }),
  ]);
  for (const r of records) {
    const appointments = missed.filter((a) => a.patientRecordId === r.id);
    result.set(r.id, strikeSummary({ appointments, override: r.onlineBookingOverride, now }));
  }
  return result;
}

/** When this patient last received a "first-time courtesy" waiver (deposit or no-show), or null. */
async function lastCourtesyAt(recordId) {
  const appointmentIds = (await Appointment.findAll({ where: { patientRecordId: recordId }, attributes: ['id', 'strikeWaived', 'strikeWaivedReason', 'updatedAt'] }));
  const fromStrikes = appointmentIds
    .filter((a) => a.strikeWaived && String(a.strikeWaivedReason || '').startsWith('courtesy'))
    .map((a) => a.updatedAt);
  const payment = await Payment.findOne({
    where: { appointmentId: { [Op.in]: appointmentIds.map((a) => a.id) }, reasonCategory: 'courtesy' },
    order: [['createdAt', 'DESC']],
  });
  const dates = [...fromStrikes, payment && payment.createdAt].filter(Boolean).map((d) => new Date(d).getTime());
  return dates.length ? new Date(Math.max(...dates)) : null;
}

module.exports = { strikesFor, lastCourtesyAt };
