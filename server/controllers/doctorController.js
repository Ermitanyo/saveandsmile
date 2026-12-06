const { Op } = require('sequelize');
const { sequelize, User, DoctorSchedule } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/respond');
const { parseId } = require('../utils/validate');
const { bookableDoctors } = require('../services/availabilityService');
const { audit } = require('../services/auditService');

// Public: doctors a patient can choose when booking.
exports.list = asyncHandler(async (req, res) => ok(res, await bookableDoctors()));

// ---- Regular duty days (lead doctor) ------------------------------------------------
// Doctors work the clinic's opening hours. The lead doctor marks each doctor's regular days off
// (e.g. "Dr. Santos does not work on Sundays"). One-off absences are leave requests (leaveController).

// GET /api/doctors/duty -> [{ id, name, isLeadDoctor, days: [true x7] }]  (index 0 = Sunday)
exports.getDuty = asyncHandler(async (req, res) => {
  const doctors = await bookableDoctors();
  const rows = await DoctorSchedule.findAll({ where: { doctorId: { [Op.in]: doctors.map((d) => d.id) } } });
  return ok(res, doctors.map((d) => ({
    ...d,
    days: [0, 1, 2, 3, 4, 5, 6].map((dow) => {
      const r = rows.find((x) => x.doctorId === d.id && x.dayOfWeek === dow);
      return r ? r.isOpen : true; // no row = on duty whenever the clinic is open
    }),
  })));
});

// PUT /api/doctors/:doctorId/duty  { days: [true|false x7] }
exports.updateDuty = asyncHandler(async (req, res) => {
  const id = parseId(req.params.doctorId, 'doctor ID');
  const doctor = await User.findOne({ where: { id, role: 'doctor' } });
  if (!doctor) throw new AppError(404, 'We could not find this doctor.', 'NOT_FOUND');
  const days = req.body && req.body.days;
  if (!Array.isArray(days) || days.length !== 7 || days.some((d) => typeof d !== 'boolean')) {
    throw new AppError(400, 'Please choose on duty / day off for all 7 days.', 'VALIDATION_ERROR');
  }
  await sequelize.transaction(async (transaction) => {
    for (let dow = 0; dow < 7; dow += 1) {
      const existing = await DoctorSchedule.findOne({ where: { doctorId: id, dayOfWeek: dow }, transaction });
      // Hours are not used any more (the clinic's hours apply); the columns keep simple placeholders.
      const row = { isOpen: days[dow], openTime: '00:00', closeTime: '23:59', breakStart: null, breakEnd: null };
      if (existing) await existing.update(row, { transaction });
      else await DoctorSchedule.create({ ...row, doctorId: id, dayOfWeek: dow }, { transaction });
    }
    await audit({ actor: req.user, action: 'doctor.duty.update', entity: 'DoctorSchedule', entityId: id, summary: 'Changed regular duty days', transaction });
  });
  return ok(res, { id, days }, 'Duty days saved');
});
