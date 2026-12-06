// Database-backed availability: loads clinic hours, each doctor's duty days, holidays, approved leave
// and existing appointments, then hands them to the pure slot engine (slotEngine.js).
const { Op } = require('sequelize');
const {
  User, DoctorProfile, ClinicSchedule, DoctorSchedule, DoctorLeave, BlockedDate, Appointment,
} = require('../models');
const {
  computeSlots, effectiveSchedule, mergeDoctorSlots, ACTIVE_STATUSES,
} = require('./slotEngine');
const { getSettings } = require('./settingsService');
const { leaveOn } = require('./leaveRules');
const { dayRange, toInstant, datesInMonth, addDays, dayOfWeek } = require('../utils/time');
const AppError = require('../utils/AppError');

// Doctors patients can book: active account and active doctor profile.
async function bookableDoctors({ doctorId = null, transaction } = {}) {
  const where = { role: 'doctor', isActive: true };
  if (doctorId) where.id = doctorId;
  const rows = await User.findAll({
    where,
    include: [{ model: DoctorProfile, as: 'doctorProfile', where: { isActive: true }, required: true }],
    order: [['id', 'ASC']],
    transaction,
  });
  if (doctorId && rows.length === 0) throw new AppError(404, 'This doctor is not available for booking.', 'NOT_FOUND');
  return rows.map((u) => ({ id: u.id, name: u.doctorProfile.displayName, isLeadDoctor: u.doctorProfile.isLeadDoctor }));
}

// Everything needed to compute slots for some doctors over a date range [fromDate, toDate].
async function loadContext({ doctorIds, fromDate, toDate, excludeAppointmentId, transaction }) {
  const opts = transaction ? { transaction } : {};
  const from = toInstant(fromDate, '00:00');
  const to = toInstant(addDays(toDate, 1), '00:00');
  const apptWhere = {
    doctorId: { [Op.in]: doctorIds },
    status: { [Op.in]: ACTIVE_STATUSES },
    startAt: { [Op.lt]: to },
    endAt: { [Op.gt]: from },
  };
  if (excludeAppointmentId) apptWhere.id = { [Op.ne]: excludeAppointmentId };

  const [settings, clinicDays, doctorDays, blocked, timeOff, appointments] = await Promise.all([
    getSettings(opts),
    ClinicSchedule.findAll(opts),
    DoctorSchedule.findAll({ where: { doctorId: { [Op.in]: doctorIds } }, ...opts }),
    BlockedDate.findAll({ where: { date: { [Op.between]: [fromDate, toDate] } }, ...opts }),
    // Approved leave that touches the date range (only approved leave blocks booking).
    DoctorLeave.findAll({
      where: { doctorId: { [Op.in]: doctorIds }, status: 'approved', startDate: { [Op.lte]: toDate }, endDate: { [Op.gte]: fromDate } },
      ...opts,
    }),
    Appointment.findAll({ where: apptWhere, attributes: ['id', 'doctorId', 'startAt', 'endAt'], ...opts }),
  ]);

  return {
    settings,
    clinicByDay: new Map(clinicDays.map((d) => [d.dayOfWeek, d])),
    doctorByDay: new Map(doctorDays.map((d) => [`${d.doctorId}:${d.dayOfWeek}`, d])),
    blocked: new Set(blocked.map((b) => b.date)),
    leaves: timeOff,
    appointments,
  };
}

function slotsFor(ctx, { doctorId, date, service, bypassRules, now }) {
  const dow = dayOfWeek(date);
  const [dayStart, dayEnd] = dayRange(date);
  const leave = leaveOn(ctx.leaves.filter((l) => l.doctorId === doctorId), date);
  return computeSlots({
    date,
    durationMinutes: service.durationMinutes,
    schedule: effectiveSchedule(ctx.clinicByDay.get(dow), ctx.doctorByDay.get(`${doctorId}:${dow}`), leave.windows),
    isBlocked: ctx.blocked.has(date) || leave.offAllDay,
    appointments: ctx.appointments.filter((a) => a.doctorId === doctorId && a.startAt < dayEnd && a.endAt > dayStart),
    settings: ctx.settings,
    now,
    bypassRules,
  });
}

/**
 * Free start times on one date. doctorId = null means "any doctor" (first available).
 * Each slot lists the doctorIds free at that time.
 */
async function getSlotsForDate({
  service, date, doctorId = null, bypassRules = false, excludeAppointmentId = null, transaction, now = new Date(),
}) {
  const doctors = await bookableDoctors({ doctorId, transaction });
  if (doctors.length === 0) return [];
  const ctx = await loadContext({ doctorIds: doctors.map((d) => d.id), fromDate: date, toDate: date, excludeAppointmentId, transaction });
  return mergeDoctorSlots(doctors.map((d) => ({
    doctorId: d.id, slots: slotsFor(ctx, { doctorId: d.id, date, service, bypassRules, now }),
  })));
}

// For the calendar: which dates in a month have at least one free slot (for this doctor or any doctor)?
async function getAvailableDates({
  service, month, doctorId = null, bypassRules = false, excludeAppointmentId = null, now = new Date(),
}) {
  const dates = datesInMonth(month);
  const doctors = await bookableDoctors({ doctorId });
  if (doctors.length === 0) return [];
  const ctx = await loadContext({
    doctorIds: doctors.map((d) => d.id), fromDate: dates[0], toDate: dates[dates.length - 1], excludeAppointmentId,
  });
  return dates.filter((date) => doctors.some((d) => slotsFor(ctx, { doctorId: d.id, date, service, bypassRules, now }).length > 0));
}

// How many (not cancelled / expired) appointments each doctor has on a date. Used by "first available".
async function bookingsPerDoctor({ doctorIds, date, transaction }) {
  const [from, to] = dayRange(date);
  const rows = await Appointment.findAll({
    where: {
      doctorId: { [Op.in]: doctorIds },
      status: { [Op.notIn]: ['cancelled', 'expired'] },
      startAt: { [Op.gte]: from, [Op.lt]: to },
    },
    attributes: ['doctorId'],
    transaction,
  });
  const counts = new Map(doctorIds.map((id) => [id, 0]));
  rows.forEach((r) => counts.set(r.doctorId, (counts.get(r.doctorId) || 0) + 1));
  return counts;
}

module.exports = { getSlotsForDate, getAvailableDates, bookableDoctors, bookingsPerDoctor };
