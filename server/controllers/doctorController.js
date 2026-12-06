const { Op } = require('sequelize');
const { sequelize, User, DoctorSchedule, DoctorTimeOff, Appointment } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { manilaDate, dayRange } = require('../utils/time');
const { parseWeek, shapeDay } = require('../utils/weekSchedule');
const { bookableDoctors } = require('../services/availabilityService');
const { ACTIVE_STATUSES } = require('../services/slotEngine');
const { audit } = require('../services/auditService');

// Public: doctors a patient can choose when booking.
exports.list = asyncHandler(async (req, res) => ok(res, await bookableDoctors()));

// ":doctorId" is "me" or a number. A doctor manages their own schedule; the lead doctor manages everyone's.
async function targetDoctor(req) {
  const id = req.params.doctorId === 'me' ? req.user.id : parseId(req.params.doctorId, 'doctor ID');
  if (id !== req.user.id && !req.user.isLeadDoctor) {
    throw new AppError(403, "Only the lead doctor can change another doctor's schedule.", 'FORBIDDEN');
  }
  const doctor = await User.findOne({ where: { id, role: 'doctor' } });
  if (!doctor) throw new AppError(404, 'We could not find this doctor.', 'NOT_FOUND');
  return doctor;
}

// ---- Weekly hours -------------------------------------------------------------------

exports.getSchedule = asyncHandler(async (req, res) => {
  const doctor = await targetDoctor(req);
  const [days, timeOff] = await Promise.all([
    DoctorSchedule.findAll({ where: { doctorId: doctor.id }, order: [['dayOfWeek', 'ASC']] }),
    DoctorTimeOff.findAll({ where: { doctorId: doctor.id, date: { [Op.gte]: manilaDate(new Date()) } }, order: [['date', 'ASC']] }),
  ]);
  // A doctor without saved hours gets 7 closed days to start from.
  const byDay = new Map(days.map((d) => [d.dayOfWeek, shapeDay(d)]));
  const week = [0, 1, 2, 3, 4, 5, 6].map((dow) => byDay.get(dow) || {
    dayOfWeek: dow, isOpen: false, openTime: '09:00', closeTime: '17:00', breakStart: null, breakEnd: null,
  });
  return ok(res, { doctorId: doctor.id, days: week, timeOff });
});

exports.updateSchedule = asyncHandler(async (req, res) => {
  const doctor = await targetDoctor(req);
  const clean = parseWeek(req.body && req.body.days);
  await sequelize.transaction(async (transaction) => {
    for (const d of clean) {
      const existing = await DoctorSchedule.findOne({ where: { doctorId: doctor.id, dayOfWeek: d.dayOfWeek }, transaction });
      if (existing) await existing.update(d, { transaction });
      else await DoctorSchedule.create({ ...d, doctorId: doctor.id }, { transaction });
    }
    await audit({ actor: req.user, action: 'doctor.hours.update', entity: 'DoctorSchedule', entityId: doctor.id, summary: 'Changed weekly hours', transaction });
  });
  const days = await DoctorSchedule.findAll({ where: { doctorId: doctor.id }, order: [['dayOfWeek', 'ASC']] });
  return ok(res, { doctorId: doctor.id, days: days.map(shapeDay) }, 'Weekly hours saved');
});

// ---- Days off -----------------------------------------------------------------------

exports.addTimeOff = asyncHandler(async (req, res) => {
  const doctor = await targetDoctor(req);
  const v = new Validator(req.body);
  v.date('date', { label: 'Date' }).string('reason', { label: 'Reason', required: false, max: 255 });
  const data = v.done();
  if (data.date < manilaDate(new Date())) throw new AppError(400, 'Please choose today or a future date.', 'VALIDATION_ERROR', { date: 'Date is in the past' });
  if (await DoctorTimeOff.findOne({ where: { doctorId: doctor.id, date: data.date } })) {
    throw new AppError(409, 'That date is already marked as a day off.', 'DUPLICATE', { date: 'Already a day off' });
  }
  const row = await DoctorTimeOff.create({ ...data, doctorId: doctor.id });
  await audit({ actor: req.user, action: 'doctor.timeoff.add', entity: 'DoctorTimeOff', entityId: row.id, summary: `Day off ${data.date}` });

  const [from, to] = dayRange(data.date);
  const affected = await Appointment.count({
    where: { doctorId: doctor.id, status: { [Op.in]: ACTIVE_STATUSES }, startAt: { [Op.gte]: from, [Op.lt]: to } },
  });
  return created(res, { ...row.toJSON(), affectedAppointments: affected },
    affected > 0 ? `Day off saved. ${affected} existing appointment(s) that day need to be moved by staff.` : 'Day off saved');
});

exports.removeTimeOff = asyncHandler(async (req, res) => {
  const doctor = await targetDoctor(req);
  const id = parseId(req.params.id, 'day off ID');
  const row = await DoctorTimeOff.findOne({ where: { id, doctorId: doctor.id } });
  if (!row) throw new AppError(404, 'We could not find this day off.', 'NOT_FOUND');
  await row.destroy();
  await audit({ actor: req.user, action: 'doctor.timeoff.remove', entity: 'DoctorTimeOff', entityId: id, summary: `Removed day off ${row.date}` });
  return ok(res, null, 'Day off removed');
});

