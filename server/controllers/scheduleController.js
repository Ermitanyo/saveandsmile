const { Op } = require('sequelize');
const { sequelize, ClinicSchedule, BlockedDate, Setting, Appointment } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { manilaDate, dayRange, isValidDateStr } = require('../utils/time');
const { parseWeek, shapeDay } = require('../utils/weekSchedule');
const { getSettings, LIMITS } = require('../services/settingsService');
const { ACTIVE_STATUSES } = require('../services/slotEngine');
const { audit } = require('../services/auditService');

// ---- Clinic opening hours (the outer limit for every doctor) ----------------------

exports.getSchedules = asyncHandler(async (req, res) => {
  const rows = await ClinicSchedule.findAll({ order: [['dayOfWeek', 'ASC']] });
  return ok(res, rows.map(shapeDay));
});

// PUT /api/schedules  body: { days: [ x7 ] }  (lead doctor)
exports.updateSchedules = asyncHandler(async (req, res) => {
  const clean = parseWeek(req.body && req.body.days);
  await sequelize.transaction(async (transaction) => {
    for (const d of clean) {
      const existing = await ClinicSchedule.findOne({ where: { dayOfWeek: d.dayOfWeek }, transaction });
      if (existing) await existing.update(d, { transaction });
      else await ClinicSchedule.create(d, { transaction });
    }
    await audit({ actor: req.user, action: 'clinic.hours.update', entity: 'ClinicSchedule', summary: 'Changed clinic opening hours', transaction });
  });
  const rows = await ClinicSchedule.findAll({ order: [['dayOfWeek', 'ASC']] });
  return ok(res, rows.map(shapeDay), 'Opening hours saved');
});

// ---- Clinic-wide holidays / closed dates ------------------------------------------

exports.listBlockedDates = asyncHandler(async (req, res) => {
  const from = isValidDateStr(req.query.from) ? req.query.from : manilaDate(new Date());
  const rows = await BlockedDate.findAll({ where: { date: { [Op.gte]: from } }, order: [['date', 'ASC']], limit: 500 });
  return ok(res, rows);
});

exports.createBlockedDate = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.date('date', { label: 'Date' }).string('reason', { label: 'Reason', required: false, max: 255 });
  const data = v.done();

  if (await BlockedDate.findOne({ where: { date: data.date } })) {
    throw new AppError(409, 'The clinic is already marked closed on that date.', 'DUPLICATE', { date: 'Already blocked' });
  }
  const row = await BlockedDate.create(data);
  await audit({ actor: req.user, action: 'clinic.holiday.add', entity: 'BlockedDate', entityId: row.id, summary: `Closed ${data.date}` });

  // Warn about bookings that already exist on that day (they are not cancelled automatically).
  const [from, to] = dayRange(data.date);
  const affected = await Appointment.count({ where: { status: { [Op.in]: ACTIVE_STATUSES }, startAt: { [Op.gte]: from, [Op.lt]: to } } });
  return created(res, { ...row.toJSON(), affectedAppointments: affected },
    affected > 0
      ? `Date blocked. ${affected} existing appointment(s) on this day need to be rescheduled or cancelled by staff.`
      : 'Date blocked');
});

exports.deleteBlockedDate = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'blocked date ID');
  const row = await BlockedDate.findByPk(id);
  if (!row) throw new AppError(404, 'We could not find this closed date.', 'NOT_FOUND');
  await row.destroy(); // configuration data, not booking history, so a real delete is fine
  await audit({ actor: req.user, action: 'clinic.holiday.remove', entity: 'BlockedDate', entityId: id, summary: `Reopened ${row.date}` });
  return ok(res, null, 'Date is open again');
});

// ---- Booking rules and booking fee -------------------------------------------------

const RULE_LABELS = {
  slotIntervalMinutes: 'Slot interval (minutes)',
  minNoticeHours: 'Minimum notice (hours)',
  maxAdvanceDays: 'Booking window (days)',
  cancellationCutoffHours: 'Free reschedule until (hours before)',
  maxActivePerPatient: 'Open appointments per patient',
  bookingFeeEnabled: 'Deposit on/off',
  bookingFeeAmount: 'Deposit (PHP)',
  holdMinutes: 'Unpaid hold (minutes)',
  graceMinutes: 'Grace period for late arrivals (minutes)',
};

// Public: the booking page shows the deposit, the reschedule window and the grace period.
exports.getSettings = asyncHandler(async (req, res) => ok(res, await getSettings()));

exports.updateSettings = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  Object.entries(LIMITS).forEach(([key, [min, max]]) => v.integer(key, { label: RULE_LABELS[key], min, max }));
  const data = v.done();

  await sequelize.transaction(async (transaction) => {
    for (const [key, value] of Object.entries(data)) {
      await Setting.upsert({ key, value: String(value) }, { transaction });
    }
    await audit({
      actor: req.user, action: 'clinic.settings.update', entity: 'Setting',
      summary: `Booking rules saved (fee ${data.bookingFeeEnabled ? `PHP ${data.bookingFeeAmount}` : 'off'}, hold ${data.holdMinutes} min, reschedule until ${data.cancellationCutoffHours} h, grace ${data.graceMinutes} min)`,
      transaction,
    });
  });
  return ok(res, await getSettings(), 'Booking rules saved');
});
