const { Op } = require('sequelize');
const models = require('../models');
const { sequelize, Appointment, Service, PatientRecord, Payment, ContactLog } = models;
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { isValidDateStr, dayRange, manilaDate } = require('../utils/time');
const { getSlotsForDate } = require('../services/availabilityService');
const { ACTIVE_STATUSES } = require('../services/slotEngine');
const { getSettings } = require('../services/settingsService');
const { notifyPatient } = require('../services/notificationService');
const { checkTransition, canPatientReschedule, RESCHEDULABLE } = require('../services/statusRules');
const { strikesFor, lastCourtesyAt } = require('../services/strikeService');
const { serializeAppointment, appointmentIncludes } = require('../services/appointmentSerializer');
const { can, isClinicRole } = require('../services/permissions');
const { accessibleRecordIds, loadRecordFor } = require('../services/patientAccess');
const { audit } = require('../services/auditService');
const { canBookFor, guardianPresenceRequired, isMinor } = require('../services/ageRules');
const {
  missingProfileFields, checkUnverifiedLimit, bookingLink, needsGuardianVerification,
} = require('../services/guardianRules');
const xendit = require('../services/xenditClient');
const { onlineFeeRequired, holdUntil, checkWaiver, WAIVER_REASONS } = require('../services/paymentRules');
const { startCheckout } = require('../services/paymentService');
const { readCheckinCode } = require('../services/checkinCode');
const config = require('../config');

// Version of the booking rules the patient agrees to (shown on the review step of the booking page).
const TERMS_VERSION = '2026-12';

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

// Every booking is with one chosen doctor (each doctor has their own times).
function requireDoctor(raw) {
  if (raw === undefined || raw === null || raw === '' || raw === 'any') {
    throw new AppError(400, 'Please choose a doctor.', 'VALIDATION_ERROR', { doctorId: 'Choose a doctor' });
  }
  return parseId(raw, 'doctor ID');
}

// The doctor's own view of things they decide alone (walk-in accept, undo no-show).
const actorOf = (user) => ({ id: user.id, isLeadDoctor: Boolean(user.isLeadDoctor) });

/**
 * Re-checks inside the booking transaction that this doctor is still free at this time.
 * Throws SLOT_UNAVAILABLE when the time is no longer free.
 */
async function reserveSlot({ service, date, startTime, doctorId, bypassRules, excludeAppointmentId = null, transaction }) {
  const slots = await getSlotsForDate({ service, date, doctorId, bypassRules, excludeAppointmentId, transaction });
  const slot = slots.find((s) => s.startTime === startTime);
  if (!slot) throw new AppError(409, 'That time is no longer available. Please choose another time.', 'SLOT_UNAVAILABLE');
  return { slot, doctorId };
}

// ---- Create -----------------------------------------------------------------------

exports.create = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.integer('serviceId', { label: 'Service' }).date('date', { label: 'Date' })
    .time('startTime', { label: 'Time' }).string('notes', { label: 'Reason for visit', required: false, max: 500 })
    .integer('patientRecordId', { label: 'Patient', required: isClinicRole(req.user) });
  const data = v.done();
  const clinic = isClinicRole(req.user);
  const doctorId = requireDoctor(req.body.doctorId);
  // Patients must agree to the booking rules (deposit, rescheduling, no cancellation, late arrival).
  if (!clinic && req.body.acceptTerms !== true) {
    throw new AppError(400, 'Please read and agree to the booking rules first.', 'TERMS_REQUIRED', { acceptTerms: 'Required' });
  }
  // Clinic bookings: typed in from a phone call (default) or entered at the desk.
  const source = clinic ? (req.body.source === 'walk_in' ? 'walk_in' : 'phone') : 'online';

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
    // 3 missed visits (strikes) in 12 months: book by calling the clinic until a doctor allows it again.
    const summary = (await strikesFor([recordId])).get(recordId);
    if (summary && summary.paused) {
      throw new AppError(403, 'Online booking is paused for this patient because of missed appointments. Please call the clinic to book.', 'ONLINE_BOOKING_PAUSED');
    }
    // The patient information form must be filled in before booking online (guardianRules.js).
    const missing = missingProfileFields(entry.record);
    if (missing.length) {
      const whose = entry.relation === 'self' ? 'your' : `${entry.record.fullName}'s`;
      throw new AppError(409, `Please complete ${whose} patient information form first (${missing.map((m) => m.label.split(' (')[0].toLowerCase()).join(', ')}).`, 'PROFILE_INCOMPLETE',
        Object.fromEntries(missing.map((m) => [m.field, 'Required'])));
    }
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
        throw new AppError(409, `You already have ${settings.maxActivePerPatient} upcoming appointments for this patient, which is the limit. Please attend one before booking another.`, 'BOOKING_LIMIT');
      }
      // A guardian the clinic has not verified yet: one upcoming visit for the child (or dependent adult) until then.
      const link = entry.relation === 'guardian' ? entry.guardianship : null;
      const limit = checkUnverifiedLimit({
        link, upcomingCount: open,
        needsVerification: needsGuardianVerification({ birthDate: entry.record.birthDate, dependentAdult: entry.record.dependentAdult, link, today: manilaDate(new Date()) }),
      });
      if (!limit.ok) throw new AppError(409, limit.message, limit.code);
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
      source,
      notes: data.notes,
      termsAcceptedAt: clinic ? null : new Date(),
      termsVersion: clinic ? null : TERMS_VERSION,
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
      checkoutError = err.message; // the booking is kept; the patient can press "Continue payment" again
    }
  }

  const full = await Appointment.findByPk(appointment.id, { include: appointmentIncludes(models) });
  const body = { ...(await present(full, req.user)), checkoutUrl, checkoutError, paymentId: feePayment ? feePayment.id : null };
  let message = 'Appointment request sent. The clinic will confirm it soon.';
  if (clinic) message = 'Appointment booked and confirmed';
  else if (feePayment) message = 'Your time is on hold. Pay the deposit to confirm it.';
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
  const out = rows.map((r) => serializeAppointment(r, req.user, settings));
  if (clinic) {
    // Staff see a warning chip on patients with missed visits.
    const strikes = await strikesFor(rows.map((r) => r.patientRecordId));
    out.forEach((a) => { a.strikes = strikes.get(a.patientRecordId) || null; });
  }
  return ok(res, out);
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
  const clinic = isClinicRole(req.user);
  // Check-in of a minor: the front desk confirms the parent or guardian is with them.
  const guardianNow = data.status === 'arrived' && clinic && req.body.guardianPresent === true && !appointment.guardianPresent;
  if (guardianNow) appointment.guardianPresent = true;
  // A child booked online by a guardian the clinic has not verified: staff check the guardian's ID and
  // the child's birth certificate (or a parent's authorization letter) before checking the child in.
  let verifyLink = null;
  if (data.status === 'arrived' && clinic && appointment.patient) {
    const link = bookingLink(appointment.patient.guardianships, appointment.bookedById);
    const today = manilaDate(new Date());
    if (needsGuardianVerification({ birthDate: appointment.patient.birthDate, dependentAdult: appointment.patient.dependentAdult, link, today })) {
      if (req.body.guardianVerified !== true) {
        throw new AppError(409, isMinor(appointment.patient.birthDate, today)
          ? 'This child was booked by a parent or guardian the clinic has not verified yet. Check their ID and the child’s birth certificate (or a parent’s authorization letter), then tick "verified".'
          : 'This patient was booked by a relative the clinic has not verified yet. Check the relative’s ID and ask the patient to confirm they agree (or see an authorization letter or guardianship papers), then tick "verified".', 'GUARDIAN_VERIFY');
      }
      verifyLink = link;
    }
  }
  const settings = await getSettings();
  const result = checkTransition({ appointment, to: data.status, role: req.user.role, settings, now: new Date(), actor: actorOf(req.user) });
  if (!result.ok) throw new AppError(result.status, result.message, result.code);

  const previous = appointment.status;
  const changes = { status: data.status };
  // Record when each step of the visit happened.
  if (data.status === 'arrived') changes.arrivedAt = new Date();
  if (guardianNow) { changes.guardianPresent = true; changes.guardianPresentAt = new Date(); }
  if (data.status === 'in_progress') changes.startedAt = new Date();
  if (data.status === 'completed') changes.completedAt = new Date();

  if (data.status === 'no_show') {
    // Try to reach the patient first: at least one logged call (even "no answer").
    const calls = await ContactLog.count({ where: { appointmentId: appointment.id } });
    if (calls === 0) throw new AppError(409, 'Please call the patient and log the call before marking a no-show.', 'CALL_FIRST');
    changes.noShowAt = new Date();
    changes.noShowBy = 'staff';
  }
  if (previous === 'no_show') { changes.noShowAt = null; changes.noShowBy = null; } // undo (lead doctor)

  if (data.status === 'cancelled') {
    // Who is the cancellation for? A request the clinic declines, or the clinic cannot proceed
    // (doctor sick, typhoon...): the deposit is refunded. The patient asked (by phone): deposit kept.
    let cause = req.body.cancelType;
    if (previous === 'pending') cause = 'clinic';
    if (!['clinic', 'patient_request'].includes(cause)) {
      throw new AppError(400, 'Please say why it is cancelled: the patient asked, or the clinic cannot proceed.', 'VALIDATION_ERROR', { cancelType: 'Required' });
    }
    if (!data.reason) throw new AppError(400, 'Please write a short reason.', 'VALIDATION_ERROR', { reason: 'Required' });
    changes.cancelledBy = cause === 'clinic' ? 'clinic' : 'patient';
    changes.cancelledById = req.user.id;
    changes.cancelledAt = new Date();
    changes.cancelReason = data.reason;
  }
  // Confirmed by the clinic: stop the online payment timer.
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
  if (verifyLink) {
    await models.Guardianship.update({ verifiedAt: new Date(), verifiedById: req.user.id }, { where: { id: verifyLink.id } });
    await audit({ actor: req.user, action: 'guardian.verify', entity: 'Guardianship', entityId: verifyLink.id, summary: 'Guardian verified at check-in (ID and birth certificate / authorization checked)' });
  }
  // "Pending verification" patient: the front desk ticked that they checked a valid ID at check-in
  // (for a child, the guardian check above covers the birth certificate).
  const idChecked = data.status === 'arrived' && clinic && appointment.patient && !appointment.patient.identityVerifiedAt
    && (req.body.identityChecked === true || Boolean(verifyLink && isMinor(appointment.patient.birthDate, manilaDate(new Date()))));
  if (idChecked) {
    await models.PatientRecord.update({ identityVerifiedAt: new Date(), identityVerifiedById: req.user.id }, { where: { id: appointment.patient.id, identityVerifiedAt: null } });
    await audit({ actor: req.user, action: 'patient.verify_identity', entity: 'PatientRecord', entityId: appointment.patient.id, summary: 'Identity verified at check-in' });
  }
  await audit({ actor: req.user, action: 'appointment.status', entity: 'Appointment', entityId: appointment.id, summary: `${previous} -> ${data.status}${data.reason ? ` (${data.reason})` : ''}` });

  // Tell the patient (walk-in requests accepted by the doctor are already at the desk: no message).
  const quiet = appointment.source === 'walk_in' && ['confirmed', 'arrived', 'in_progress', 'completed'].includes(data.status);
  if (clinic && !quiet && data.status !== 'arrived' && data.status !== 'in_progress' && data.status !== 'completed') {
    await notifyPatient({
      appointment, serviceName: appointment.service.name, status: data.status,
      extra: {
        reason: data.reason,
        declined: previous === 'pending' && data.status === 'cancelled',
        refund: data.status === 'cancelled' && changes.cancelledBy === 'clinic',
      },
    });
  }
  await appointment.reload({ include: appointmentIncludes(models) }); // fresh fee status after a cancel
  return ok(res, await present(appointment, req.user), 'Appointment updated');
});

// ---- Reschedule (clinic, or the patient inside the free windows) -----------------

exports.reschedule = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.date('date', { label: 'Date' }).time('startTime', { label: 'Time' });
  const data = v.done();
  const clinic = isClinicRole(req.user);
  // Patients keep their doctor. The clinic may move it to another doctor if asked.
  const requestedDoctor = clinic && req.body.doctorId !== undefined ? requireDoctor(req.body.doctorId) : undefined;

  const appointment = await sequelize.transaction(async (transaction) => {
    await lockBookings(transaction);
    const current = await loadAppointment(req, { transaction });
    if (clinic) {
      if (!RESCHEDULABLE.includes(current.status)) {
        throw new AppError(409, `This appointment cannot be moved because it is ${current.status.replace('_', ' ')}.`, 'INVALID_TRANSITION');
      }
    } else {
      if (!can(req.user, 'booking.self')) throw new AppError(403, 'You are not allowed to do this.', 'FORBIDDEN');
      const settings = await getSettings({ transaction });
      const allowed = canPatientReschedule({ appointment: current, settings, now: new Date() });
      if (!allowed.ok) throw new AppError(409, allowed.message, allowed.code);
    }
    const doctorId = requestedDoctor === undefined ? current.doctorId : requestedDoctor;
    const { slot } = await reserveSlot({
      service: current.service, date: data.date, startTime: data.startTime, doctorId,
      bypassRules: clinic, excludeAppointmentId: current.id, transaction,
    });

    // A request still waiting for the clinic stays "pending" when the patient moves it.
    const status = !clinic && current.status === 'pending' ? 'pending' : 'rescheduled';
    const changes = { startAt: new Date(slot.startAt), endAt: new Date(slot.endAt), doctorId, status, reminderSentAt: null };
    if (!clinic) changes.patientRescheduleCount = (current.patientRescheduleCount || 0) + 1;
    await current.update(changes, { transaction });
    if (clinic) await notifyPatient({ appointment: current, serviceName: current.service.name, status: 'rescheduled', transaction });
    await audit({ actor: req.user, action: 'appointment.reschedule', entity: 'Appointment', entityId: current.id, summary: `Moved to ${data.date} ${data.startTime}${clinic ? '' : ' (by patient)'}`, transaction });
    return current;
  });

  const full = await Appointment.findByPk(appointment.id, { include: appointmentIncludes(models) });
  return ok(res, await present(full, req.user), 'Appointment moved. Your deposit stays with this appointment.');
});

// ---- Walk-in (clinic) -------------------------------------------------------------

// POST /api/appointments/walk-in
//   { patientRecordId, serviceId, doctorId, startTime, doctorAgreed?, guardianPresent?, isEmergency?, notes? }
// Today only. Either the request goes to the doctor (pending; only that doctor can accept), or the
// front desk already asked the doctor ("doctorAgreed") and the patient is checked in right away.
exports.walkIn = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.integer('patientRecordId', { label: 'Patient' }).integer('serviceId', { label: 'Service' })
    .time('startTime', { label: 'Time' }).string('notes', { label: 'Reason for visit', required: false, max: 500 });
  const data = v.done();
  const doctorId = requireDoctor(req.body.doctorId);
  const doctorAgreed = req.body.doctorAgreed === true;
  const isEmergency = req.body.isEmergency === true;
  const today = manilaDate(new Date());

  const service = await Service.findByPk(data.serviceId);
  if (!service || !service.isActive) throw new AppError(404, 'This service is not available.', 'NOT_FOUND');
  const entry = await loadRecordFor(req.user, data.patientRecordId);
  const minor = guardianPresenceRequired({ birthDate: entry.record.birthDate, today });
  if (doctorAgreed && minor && req.body.guardianPresent !== true) {
    throw new AppError(409, 'This patient is a minor. Tick that the parent or guardian is here before checking in.', 'GUARDIAN_REQUIRED');
  }

  const appointment = await sequelize.transaction(async (transaction) => {
    await lockBookings(transaction);
    const { slot } = await reserveSlot({ service, date: today, startTime: data.startTime, doctorId, bypassRules: true, transaction });
    if (new Date(slot.endAt) <= new Date()) throw new AppError(409, 'That time has already passed. Please choose a later time.', 'SLOT_UNAVAILABLE');
    const now = new Date();
    const row = await Appointment.create({
      patientRecordId: entry.record.id, doctorId, serviceId: service.id, bookedById: req.user.id,
      startAt: new Date(slot.startAt), endAt: new Date(slot.endAt),
      status: doctorAgreed ? 'arrived' : 'pending',
      source: 'walk_in', isEmergency, notes: data.notes,
      arrivedAt: doctorAgreed ? now : null,
      guardianPresent: doctorAgreed && minor, guardianPresentAt: doctorAgreed && minor ? now : null,
    }, { transaction });
    await audit({ actor: req.user, action: 'appointment.walk_in', entity: 'Appointment', entityId: row.id, summary: doctorAgreed ? 'Walk-in checked in (doctor agreed)' : 'Walk-in sent to the doctor', transaction });
    return row;
  });

  const full = await Appointment.findByPk(appointment.id, { include: appointmentIncludes(models) });
  return created(res, await present(full, req.user), doctorAgreed ? 'Walk-in checked in' : 'Walk-in sent to the doctor to accept');
});

// ---- Call log (clinic) -----------------------------------------------------------

// GET /api/appointments/:id/contacts
exports.listContacts = asyncHandler(async (req, res) => {
  const appointment = await loadAppointment(req);
  const rows = await ContactLog.findAll({
    where: { appointmentId: appointment.id }, order: [['createdAt', 'DESC']],
    include: [{ model: models.User, as: 'staff', attributes: ['id', 'name'] }],
  });
  return ok(res, rows.map((r) => ({ ...r.toJSON(), staffName: r.staff ? r.staff.name : null, staff: undefined })));
});

// POST /api/appointments/:id/contacts  { outcome, etaMinutes?, note? }
exports.addContact = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('outcome', ContactLog.OUTCOMES, { label: 'Call result' }).string('note', { label: 'Note', required: false, max: 255 });
  if (req.body.outcome === 'coming_late') v.integer('etaMinutes', { label: 'Minutes until they arrive', min: 1, max: 240 });
  const data = v.done();
  const appointment = await loadAppointment(req);
  const row = await ContactLog.create({
    appointmentId: appointment.id, staffId: req.user.id, outcome: data.outcome,
    etaMinutes: data.outcome === 'coming_late' ? data.etaMinutes : null, note: data.note,
  });
  await audit({ actor: req.user, action: 'appointment.call', entity: 'Appointment', entityId: appointment.id, summary: `Call logged: ${data.outcome}` });
  return created(res, row, 'Call logged');
});

// ---- Excuse a no-show (the appointment's own doctor) ---------------------------------

// POST /api/appointments/:id/waive-strike  { reasonCategory, note? }
exports.waiveStrike = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('reasonCategory', Object.keys(WAIVER_REASONS), { label: 'Reason' }).string('note', { label: 'Note', required: false, max: 200 });
  const data = v.done();
  const appointment = await loadAppointment(req);
  if (appointment.doctorId !== req.user.id) throw new AppError(403, 'Only the doctor of this appointment can excuse it.', 'DOCTOR_ONLY');
  if (appointment.status !== 'no_show' || appointment.strikeWaived) throw new AppError(409, 'There is no missed visit to excuse here.', 'INVALID_TRANSITION');
  const check = checkWaiver({ category: data.reasonCategory, note: data.note, lastCourtesyAt: await lastCourtesyAt(appointment.patientRecordId), now: new Date() });
  if (!check.ok) throw new AppError(409, check.message, 'WAIVER_NOT_ALLOWED');
  await appointment.update({ strikeWaived: true, strikeWaivedReason: `${data.reasonCategory}${data.note ? `: ${data.note}` : ''}` });
  await audit({ actor: req.user, action: 'appointment.strike_waived', entity: 'Appointment', entityId: appointment.id, summary: `No-show excused (${WAIVER_REASONS[data.reasonCategory]})` });
  return ok(res, await present(appointment, req.user), 'No-show excused; it no longer counts against the patient');
});

// ---- Front-desk notes (clinic) ----------------------------------------------------

exports.updateNotes = asyncHandler(async (req, res) => {
  const { staffNotes } = new Validator(req.body).string('staffNotes', { label: 'Notes', required: false, max: 1000 }).done();
  const appointment = await loadAppointment(req);
  await appointment.update({ staffNotes });
  return ok(res, await present(appointment, req.user), 'Notes saved');
});

exports.lockBookings = lockBookings;
exports.requireDoctor = requireDoctor;
exports.TERMS_VERSION = TERMS_VERSION;
exports.reserveSlot = reserveSlot;
