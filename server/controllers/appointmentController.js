const { Op } = require('sequelize');
const models = require('../models');
const { sequelize, Appointment, Service, PatientRecord, Payment } = models;
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { isValidDateStr, dayRange, manilaDate } = require('../utils/time');
const { getSlotsForDate, bookingsPerDoctor } = require('../services/availabilityService');
const { chooseDoctor, ACTIVE_STATUSES } = require('../services/slotEngine');
const { getSettings } = require('../services/settingsService');
const { notifyPatient } = require('../services/notificationService');
const { checkTransition, RESCHEDULABLE } = require('../services/statusRules');
const { serializeAppointment, appointmentIncludes } = require('../services/appointmentSerializer');
const { isClinicRole } = require('../services/permissions');
const { accessibleRecordIds, loadRecordFor } = require('../services/patientAccess');
const { audit } = require('../services/auditService');
const { canBookFor } = require('../services/ageRules');
const xendit = require('../services/xenditClient');
const { onlineFeeRequired, holdUntil } = require('../services/paymentRules');
const { startCheckout } = require('../services/paymentService');
const { readCheckinCode } = require('../services/checkinCode');
const config = require('../config');

// One fixed number used as a PostgreSQL advisory-lock key. While a booking transaction holds it,
// other booking transactions wait, so two people can never be checked against the same "free" slot.
const BOOKING_LOCK_KEY = 74120001;

const lockBookings = (transaction) =>
  sequelize.query('SELECT pg_advisory_xact_lock(:key)', { replacements: { key: BOOKING_LOCK_KEY }, transaction });

// Loads one appointment the viewer is allowed to see (patients: only their own records' appointments).
async function loadAppointment(req, options = {}) {
  const id = parseId(req.params.id, 'appointment ID');
  const where = { id };
  if (!isClinicRole(req.user)) where.patientRecordId = { [Op.in]: await accessibleRecordIds(req.user, options) };
  const appointment = await Appointment.findOne({ where, include: appointmentIncludes(models), ...options });
  if (!appointment) throw new AppError(404, 'We could not find this appointment.', 'NOT_FOUND');
  return appointment;
}

const present = async (appointment, user) => serializeAppointment(appointment, user, await getSettings());

// "doctorId": a number, or missing / null / "any" for first available.
function parseDoctorChoice(raw) {
  if (raw === undefined || raw === null || raw === '' || raw === 'any') return null;
  return parseId(raw, 'doctor ID');
}

/**
 * Picks the slot (and the doctor, for "first available") inside the booking transaction.
 * Throws SLOT_UNAVAILABLE when the time is no longer free.
 */
async function reserveSlot({ service, date, startTime, doctorId, bypassRules, excludeAppointmentId = null, transaction }) {
  const slots = await getSlotsForDate({ service, date, doctorId, bypassRules, excludeAppointmentId, transaction });
  const slot = slots.find((s) => s.startTime === startTime);
  if (!slot) throw new AppError(409, 'That time is no longer available. Please choose another time.', 'SLOT_UNAVAILABLE');
  let chosen = doctorId;
  if (!chosen) {
    const counts = await bookingsPerDoctor({ doctorIds: slot.doctorIds, date, transaction });
    chosen = chooseDoctor(slot.doctorIds.map((id) => ({ doctorId: id, bookingsThatDay: counts.get(id) || 0 })));
  }
  return { slot, doctorId: chosen };
}

// ---- Create -----------------------------------------------------------------------

exports.create = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.integer('serviceId', { label: 'Service' }).date('date', { label: 'Date' })
    .time('startTime', { label: 'Time' }).string('notes', { label: 'Reason for visit', required: false, max: 500 })
    .integer('patientRecordId', { label: 'Patient', required: isClinicRole(req.user) });
  const data = v.done();
  const clinic = isClinicRole(req.user);
  const doctorId = parseDoctorChoice(req.body.doctorId);

  const service = await Service.findByPk(data.serviceId);
  if (!service || !service.isActive) throw new AppError(404, 'This service is not available for booking.', 'NOT_FOUND');

  // Who is this for? Clinic: any record. Patient: their own record unless they pick one they manage.
  let recordId = data.patientRecordId;
  if (!clinic && !recordId) {
    const own = await PatientRecord.findOne({ where: { userId: req.user.id } });
    if (!own) throw new AppError(409, 'Your patient record is missing. Please contact the clinic.', 'NO_RECORD');
    recordId = own.id;
  }
  // 404 if a patient picks a record they do not manage; then the guardian / age rules (ageRules.js).
  const entry = await loadRecordFor(req.user, recordId);
  if (!clinic) {
    const eligibility = canBookFor({ ...entry, today: manilaDate(new Date()) });
    if (!eligibility.ok) throw new AppError(403, eligibility.message, eligibility.code);
  }

  let payFee = false; // patient's online booking that must pay the booking fee through Xendit
  let feePayment = null;
  const appointment = await sequelize.transaction(async (transaction) => {
    await lockBookings(transaction);
    const settings = await getSettings({ transaction });
    payFee = onlineFeeRequired({ settings, bookedByClinic: clinic, gatewayConfigured: xendit.isConfigured() });

    if (!clinic) {
      const open = await Appointment.count({
        where: { patientRecordId: recordId, status: { [Op.in]: ACTIVE_STATUSES }, startAt: { [Op.gte]: new Date() } },
        transaction,
      });
      if (open >= settings.maxActivePerPatient) {
        throw new AppError(409, `You already have ${settings.maxActivePerPatient} upcoming appointments for this patient, which is the limit. Please cancel or attend one before booking another.`, 'BOOKING_LIMIT');
      }
    }

    // Re-check availability on the server. The browser's list may be out of date.
    const { slot, doctorId: chosenDoctor } = await reserveSlot({
      service, date: data.date, startTime: data.startTime, doctorId, bypassRules: clinic, transaction,
    });

    const row = await Appointment.create({
      patientRecordId: recordId,
      doctorId: chosenDoctor,
      serviceId: service.id,
      bookedById: req.user.id,
      startAt: new Date(slot.startAt),
      endAt: new Date(slot.endAt),
      // Clinic-entered bookings (walk-ins, phone calls) are confirmed right away; online requests wait.
      status: clinic ? 'confirmed' : 'pending',
      notes: data.notes,
      // Unpaid online bookings hold the time slot for `holdMinutes`, then expire (paymentService.expireHolds).
      holdExpiresAt: payFee ? holdUntil(new Date(), settings.holdMinutes) : null,
    }, { transaction });

    if (payFee) {
      feePayment = await Payment.create({ appointmentId: row.id, method: 'online', status: 'pending', amount: settings.bookingFeeAmount }, { transaction });
    }
    await notifyPatient({ appointment: row, serviceName: service.name, status: row.status, extra: { awaitingPayment: payFee }, transaction });
    await audit({ actor: req.user, action: 'appointment.create', entity: 'Appointment', entityId: row.id, summary: `Booked (${row.status})`, transaction });
    return row;
  });

  // Open the Xendit payment page (outside the booking transaction: it is a network call).
  let checkoutUrl = null;
  let checkoutError = null;
  if (feePayment) {
    try {
      checkoutUrl = await startCheckout({ payment: feePayment, appointment, serviceName: service.name });
    } catch (err) {
      checkoutError = err.message; // the booking is kept; the patient can press "Pay now" again
    }
  }

  const full = await Appointment.findByPk(appointment.id, { include: appointmentIncludes(models) });
  const body = { ...(await present(full, req.user)), checkoutUrl, checkoutError, paymentId: feePayment ? feePayment.id : null };
  let message = 'Appointment request sent. The clinic will confirm it soon.';
  if (clinic) message = 'Appointment booked and confirmed';
  else if (feePayment) message = 'Your time is on hold. Pay the booking fee to confirm it.';
  return created(res, body, message);
});

// ---- List / read ------------------------------------------------------------------

exports.list = asyncHandler(async (req, res) => {
  const clinic = isClinicRole(req.user);
  const where = {};
  if (!clinic) where.patientRecordId = { [Op.in]: await accessibleRecordIds(req.user) };

  const { status, from, to, search, patientRecordId, doctorId, order } = req.query;

  if (status) {
    const list = String(status).split(',').map((s) => s.trim()).filter(Boolean);
    if (list.some((s) => !Appointment.STATUSES.includes(s))) throw new AppError(400, 'Please choose a valid status filter.', 'VALIDATION_ERROR');
    where.status = { [Op.in]: list };
  }
  if (from !== undefined && !isValidDateStr(from)) throw new AppError(400, 'Please enter a valid start date.', 'VALIDATION_ERROR');
  if (to !== undefined && !isValidDateStr(to)) throw new AppError(400, 'Please enter a valid end date.', 'VALIDATION_ERROR');
  if (from || to) {
    where.startAt = {};
    if (from) where.startAt[Op.gte] = dayRange(from)[0];
    if (to) where.startAt[Op.lt] = dayRange(to)[1];
  }
  if (clinic && patientRecordId !== undefined) where.patientRecordId = parseId(patientRecordId, 'patient ID');
  if (doctorId !== undefined && doctorId !== '') where.doctorId = doctorId === 'me' ? req.user.id : parseId(doctorId, 'doctor ID');

  const include = appointmentIncludes(models);
  if (clinic && typeof search === 'string' && search.trim()) {
    const like = { [Op.iLike]: `%${search.trim().slice(0, 80).replace(/[%_\\]/g, '\\$&')}%` };
    include[0] = { ...include[0], where: { [Op.or]: [{ fullName: like }, { phone: like }, { guardianName: like }] }, required: true };
  }

  const rows = await Appointment.findAll({
    where, include, order: [['startAt', order === 'desc' ? 'DESC' : 'ASC']], limit: 500,
  });
  const settings = await getSettings();
  return ok(res, rows.map((r) => serializeAppointment(r, req.user, settings)));
});

// POST /api/appointments/check-in  { code }  (clinic: the scanned QR code from the patient's phone)
// Finds the appointment; the front desk then presses "Check in" (the usual status rules apply).
exports.checkInLookup = asyncHandler(async (req, res) => {
  const id = readCheckinCode(req.body && req.body.code, config.jwt.secret);
  if (!id) throw new AppError(400, 'This is not a valid Save & Smile check-in code.', 'INVALID_CODE');
  const appointment = await Appointment.findByPk(id, { include: appointmentIncludes(models) });
  if (!appointment) throw new AppError(404, 'We could not find the appointment for this code.', 'NOT_FOUND');
  await audit({ actor: req.user, action: 'appointment.checkin_scan', entity: 'Appointment', entityId: id, summary: 'Check-in QR scanned' });
  return ok(res, await present(appointment, req.user));
});

exports.getOne = asyncHandler(async (req, res) => {
  const appointment = await loadAppointment(req);
  return ok(res, await present(appointment, req.user));
});

// ---- Status changes ---------------------------------------------------------------

exports.changeStatus = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('status', Appointment.STATUSES).string('reason', { label: 'Reason', required: false, max: 255 });
  const data = v.done();

  const appointment = await loadAppointment(req);
  // Check-in of a minor: the front desk confirms the parent or guardian is with them.
  const guardianNow = data.status === 'arrived' && isClinicRole(req.user) && req.body.guardianPresent === true && !appointment.guardianPresent;
  if (guardianNow) appointment.guardianPresent = true;
  const settings = await getSettings();
  const result = checkTransition({ appointment, to: data.status, role: req.user.role, settings, now: new Date() });
  if (!result.ok) throw new AppError(result.status, result.message, result.code);

  const previous = appointment.status;
  const changes = { status: data.status };
  // Record when each step of the visit happened.
  if (data.status === 'arrived') changes.arrivedAt = new Date();
  if (guardianNow) { changes.guardianPresent = true; changes.guardianPresentAt = new Date(); }
  if (data.status === 'in_progress') changes.startedAt = new Date();
  if (data.status === 'completed') changes.completedAt = new Date();
  if (data.status === 'cancelled') {
    changes.cancelledBy = isClinicRole(req.user) ? 'clinic' : 'patient';
    changes.cancelledById = req.user.id;
    changes.cancelledAt = new Date();
    changes.cancelReason = data.reason;
    changes.cancelledLate = Boolean(result.late); // late patient cancellation: booking fee is not refunded
  }
  // Confirmed by the clinic (e.g. the patient will pay at the desk): stop the online payment timer.
  // Cancelled: close any unpaid Xendit page so it can no longer be paid.
  if (data.status === 'confirmed' || data.status === 'cancelled') changes.holdExpiresAt = null;
  let closeCheckouts = () => {};
  if (data.status === 'cancelled') {
    const pending = await Payment.findAll({ where: { appointmentId: appointment.id, method: 'online', status: 'pending' } });
    await Payment.update({ status: 'expired' }, { where: { id: pending.map((p) => p.id) } });
    closeCheckouts = () => pending.forEach((p) => p.checkoutSessionId && xendit.expireCheckout(p.checkoutSessionId).catch(() => {}));
  }
  await appointment.update(changes);
  closeCheckouts();
  await audit({ actor: req.user, action: 'appointment.status', entity: 'Appointment', entityId: appointment.id, summary: `${previous} -> ${data.status}` });

  // Tell the patient when the clinic changed something (patients already know what they just did).
  if (isClinicRole(req.user)) {
    await notifyPatient({
      appointment, serviceName: appointment.service.name, status: data.status,
      extra: { reason: data.reason, declined: previous === 'pending' && data.status === 'cancelled' },
    });
  }
  await appointment.reload({ include: appointmentIncludes(models) }); // fresh fee status after a cancel
  return ok(res, await present(appointment, req.user), 'Appointment updated');
});

// ---- Reschedule (clinic) ----------------------------------------------------------

exports.reschedule = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.date('date', { label: 'Date' }).time('startTime', { label: 'Time' });
  const data = v.done();
  const requestedDoctor = req.body.doctorId === undefined ? undefined : parseDoctorChoice(req.body.doctorId);

  const appointment = await sequelize.transaction(async (transaction) => {
    await lockBookings(transaction);
    const current = await loadAppointment(req, { transaction });
    if (!RESCHEDULABLE.includes(current.status)) {
      throw new AppError(409, `This appointment cannot be moved because it is ${current.status.replace('_', ' ')}.`, 'INVALID_TRANSITION');
    }
    // Same doctor unless the clinic picks another one (or "any").
    const doctorId = requestedDoctor === undefined ? current.doctorId : requestedDoctor;
    const { slot, doctorId: chosen } = await reserveSlot({
      service: current.service, date: data.date, startTime: data.startTime, doctorId,
      bypassRules: true, excludeAppointmentId: current.id, transaction,
    });

    await current.update({ startAt: new Date(slot.startAt), endAt: new Date(slot.endAt), doctorId: chosen, status: 'rescheduled' }, { transaction });
    await notifyPatient({ appointment: current, serviceName: current.service.name, status: 'rescheduled', transaction });
    await audit({ actor: req.user, action: 'appointment.reschedule', entity: 'Appointment', entityId: current.id, summary: `Moved to ${data.date} ${data.startTime}`, transaction });
    return current;
  });

  const full = await Appointment.findByPk(appointment.id, { include: appointmentIncludes(models) });
  return ok(res, await present(full, req.user), 'Appointment rescheduled');
});

// ---- Front-desk notes (clinic) ----------------------------------------------------

exports.updateNotes = asyncHandler(async (req, res) => {
  const { staffNotes } = new Validator(req.body).string('staffNotes', { label: 'Notes', required: false, max: 1000 }).done();
  const appointment = await loadAppointment(req);
  await appointment.update({ staffNotes });
  return ok(res, await present(appointment, req.user), 'Notes saved');
});

exports.lockBookings = lockBookings;
exports.reserveSlot = reserveSlot;
