const { Service } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/respond');
const { parseId } = require('../utils/validate');
const { isValidDateStr, isValidMonthStr } = require('../utils/time');
const { getSlotsForDate, getAvailableDates } = require('../services/availabilityService');
const { isClinicRole } = require('../services/permissions');

async function loadService(raw) {
  const service = await Service.findByPk(parseId(raw, 'service ID'));
  if (!service || !service.isActive) throw new AppError(404, 'This service is not available for booking.', 'NOT_FOUND');
  return service;
}

const isClinic = (req) => Boolean(req.user && isClinicRole(req.user));

// doctorId: a number, or missing / "any" for any doctor (first available).
const doctorOf = (req) => (req.query.doctorId && req.query.doctorId !== 'any' ? parseId(req.query.doctorId, 'doctor ID') : null);

// Clinic users rescheduling an appointment can ask to ignore that appointment's own time.
const excludeId = (req) => (isClinic(req) && req.query.excludeAppointmentId ? parseId(req.query.excludeAppointmentId, 'appointment ID') : null);

// GET /api/availability/dates?serviceId=1&month=2026-11&doctorId=3|any
exports.dates = asyncHandler(async (req, res) => {
  const service = await loadService(req.query.serviceId);
  if (!isValidMonthStr(req.query.month)) throw new AppError(400, 'Please choose a valid month.', 'VALIDATION_ERROR', { month: 'Invalid month' });
  const dates = await getAvailableDates({
    service, month: req.query.month, doctorId: doctorOf(req), bypassRules: isClinic(req), excludeAppointmentId: excludeId(req),
  });
  return ok(res, { serviceId: service.id, month: req.query.month, dates });
});

// GET /api/availability/slots?serviceId=1&date=2026-11-05&doctorId=3|any
// Each slot lists doctorIds: the doctors free at that time.
exports.slots = asyncHandler(async (req, res) => {
  const service = await loadService(req.query.serviceId);
  if (!isValidDateStr(req.query.date)) throw new AppError(400, 'Please enter a valid date.', 'VALIDATION_ERROR', { date: 'Invalid date' });
  const slots = await getSlotsForDate({
    service, date: req.query.date, doctorId: doctorOf(req), bypassRules: isClinic(req), excludeAppointmentId: excludeId(req),
  });
  return ok(res, { serviceId: service.id, date: req.query.date, slots });
});
