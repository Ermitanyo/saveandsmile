const { Op } = require('sequelize');
const config = require('../config');
const models = require('../models');
const { sequelize, Appointment, Payment, Service, PatientRecord, User, WebhookEvent } = models;
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { isValidDateStr, dayRange, manilaDate, manilaTime } = require('../utils/time');
const { isClinicRole } = require('../services/permissions');
const { accessibleRecordIds } = require('../services/patientAccess');
const { getSettings } = require('../services/settingsService');
const { audit } = require('../services/auditService');
const xendit = require('../services/xenditClient');
const { verifyCallbackToken, isHoldExpired, currentPayment, refundDue, checkWaiver, WAIVER_REASONS } = require('../services/paymentRules');
const { lastCourtesyAt } = require('../services/strikeService');
const { startCheckout, markOnlinePaid, refreshFromProvider } = require('../services/paymentService');

// An appointment this user may see (patients: only records they manage), with its payments.
async function loadAppointment(req, id) {
  const where = { id };
  if (!isClinicRole(req.user)) where.patientRecordId = { [Op.in]: await accessibleRecordIds(req.user) };
  const appt = await Appointment.findOne({
    where,
    include: [{ model: Service, as: 'service' }, { model: Payment, as: 'payments' }, { model: PatientRecord, as: 'patient', attributes: ['id', 'fullName'] }],
  });
  if (!appt) throw new AppError(404, 'We could not find this appointment.', 'NOT_FOUND');
  return appt;
}

const publicPayment = (p) => ({
  id: p.id, appointmentId: p.appointmentId, method: p.method, status: p.status, amount: p.amount,
  reference: p.reference, notes: p.notes, paidAt: p.paidAt, refundedAt: p.refundedAt, createdAt: p.createdAt,
});

// Close any unpaid Xendit page for this appointment (after a cash payment, a waiver or a cancel).
async function closePendingOnline(appointment, transaction) {
  const pending = appointment.payments.filter((p) => p.method === 'online' && p.status === 'pending');
  for (const p of pending) await p.update({ status: 'expired' }, { transaction });
  return () => pending.forEach((p) => p.checkoutSessionId && xendit.expireCheckout(p.checkoutSessionId).catch(() => {}));
}

// ---- Xendit webhook (public; trust comes from the x-callback-token header) --------------
// Xendit calls this when a payment session is completed (paid) or expires.
// We do not trust the message body for the money: on "completed" we ask Xendit for the session
// ourselves, so a fake or altered message cannot confirm a booking.
exports.webhook = async (req, res) => {
  if (!verifyCallbackToken({ given: req.get('x-callback-token'), expected: config.xendit.webhookToken })) {
    return res.status(401).json({ success: false, message: 'Invalid webhook token' });
  }
  const event = req.body || {};
  const data = event.data || {};
  const type = String(event.event || 'unknown').slice(0, 80);
  const sessionId = data.payment_session_id;
  if (!sessionId) return res.json({ success: true, message: 'Ignored' }); // not a payment-session event
  const eventId = `${sessionId}:${type}`.slice(0, 80); // Xendit may resend the same event
  try {
    if (await WebhookEvent.findOne({ where: { eventId } })) return res.json({ success: true, message: 'Already processed' });
    let outcome = 'ignored';
    if (type === 'payment_session.completed') {
      const payment = await Payment.findOne({ where: { checkoutSessionId: sessionId } });
      outcome = payment ? `payment is ${await refreshFromProvider(payment)}` : 'unknown payment session';
    } else if (type === 'payment_session.expired') {
      outcome = 'expired (the hold sweep releases the slot)';
    }
    await WebhookEvent.create({ provider: 'xendit', eventId, type, outcome });
    return res.json({ success: true });
  } catch (err) {
    // A 500 makes Xendit retry later; refreshFromProvider / markOnlinePaid are safe to repeat.
    console.error('[xendit webhook] processing failed:', err.message);
    return res.status(500).json({ success: false });
  }
};

// ---- Patient: pay / check -----------------------------------------------------------

// POST /api/payments/appointment/:id/checkout -> { checkoutUrl }  ("Pay now" / try again)
exports.checkout = asyncHandler(async (req, res) => {
  const appt = await loadAppointment(req, parseId(req.params.id, 'appointment ID'));
  if (appt.status !== 'pending' || !appt.holdExpiresAt) throw new AppError(409, 'This appointment has no booking fee waiting to be paid.', 'NOTHING_TO_PAY');
  if (isHoldExpired({ holdExpiresAt: appt.holdExpiresAt, now: new Date() })) {
    throw new AppError(409, 'The time to pay for this booking has run out. Please book again.', 'HOLD_EXPIRED');
  }
  let payment = appt.payments.find((p) => p.method === 'online' && p.status === 'pending');
  if (payment && payment.checkoutUrl) return ok(res, { checkoutUrl: payment.checkoutUrl, paymentId: payment.id });
  if (!payment) {
    const settings = await getSettings();
    payment = await Payment.create({ appointmentId: appt.id, method: 'online', status: 'pending', amount: settings.bookingFeeAmount });
  }
  const checkoutUrl = await startCheckout({ payment, appointment: appt, serviceName: appt.service.name });
  return ok(res, { checkoutUrl, paymentId: payment.id });
});

// POST /api/payments/:id/refresh  ("I have paid" / the success page: asks Xendit directly)
exports.refresh = asyncHandler(async (req, res) => {
  const payment = await Payment.findByPk(parseId(req.params.id, 'payment ID'));
  if (!payment) throw new AppError(404, 'We could not find this payment.', 'NOT_FOUND');
  const appt = await loadAppointment(req, payment.appointmentId); // also checks access
  if (xendit.isConfigured()) await refreshFromProvider(payment);
  await appt.reload();
  return ok(res, {
    paymentStatus: payment.status, appointmentStatus: appt.status, amount: payment.amount,
    service: appt.service.name, date: manilaDate(appt.startAt), startTime: manilaTime(appt.startAt),
  });
});

// GET /api/payments/appointment/:id
exports.listForAppointment = asyncHandler(async (req, res) => {
  const appt = await loadAppointment(req, parseId(req.params.id, 'appointment ID'));
  return ok(res, appt.payments.sort((a, b) => a.id - b.id).map(publicPayment));
});

// ---- Clinic: record, waive, refund ---------------------------------------------------

// POST /api/payments/appointment/:id/manual  { method: cash|gcash|bank, amount?, reference? }
exports.recordManual = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('method', ['cash', 'gcash', 'bank'], { label: 'payment method' })
    .string('reference', { label: 'Receipt / reference number', required: false, max: 80 })
    .string('notes', { label: 'Notes', required: false, max: 255 });
  const data = v.done();
  const settings = await getSettings();
  const amount = req.body.amount === undefined || req.body.amount === '' ? settings.bookingFeeAmount : Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
    throw new AppError(400, 'Please enter a valid amount.', 'VALIDATION_ERROR', { amount: 'Enter an amount between ₱1 and ₱100,000' });
  }
  const appt = await loadAppointment(req, parseId(req.params.id, 'appointment ID'));
  if (['paid', 'waived'].includes((currentPayment(appt.payments) || {}).status)) {
    throw new AppError(409, 'The booking fee for this appointment is already settled.', 'ALREADY_PAID');
  }
  let afterCommit = () => {};
  const payment = await sequelize.transaction(async (transaction) => {
    afterCommit = await closePendingOnline(appt, transaction);
    const p = await Payment.create({
      appointmentId: appt.id, method: data.method, status: 'paid', amount, paidAt: new Date(),
      recordedById: req.user.id, reference: data.reference, notes: data.notes,
    }, { transaction });
    if (appt.holdExpiresAt) await appt.update({ holdExpiresAt: null }, { transaction }); // paid at the desk: stop the online timer
    await audit({ actor: req.user, action: 'payment.manual', entity: 'Payment', entityId: p.id, summary: `Recorded ${data.method} payment ₱${amount}`, transaction });
    return p;
  });
  afterCommit();
  return created(res, publicPayment(payment), 'Payment recorded');
});

// Waivers and refunds are decided by the doctor the appointment is booked with, for a listed reason.
function onlyOwnDoctor(req, appt) {
  if (appt.doctorId !== req.user.id) throw new AppError(403, 'Only the doctor of this appointment can do this.', 'DOCTOR_ONLY');
}
async function readWaiverReason(req, appt, { required = true } = {}) {
  const v = new Validator(req.body);
  v.oneOf('reasonCategory', Object.keys(WAIVER_REASONS), { label: 'Reason', required }).string('notes', { label: 'Note', required: false, max: 255 });
  const data = v.done();
  if (!data.reasonCategory) return data;
  const check = checkWaiver({ category: data.reasonCategory, note: data.notes, lastCourtesyAt: await lastCourtesyAt(appt.patientRecordId), now: new Date() });
  if (!check.ok) throw new AppError(409, check.message, 'WAIVER_NOT_ALLOWED');
  return data;
}

// POST /api/payments/appointment/:id/waive  { reasonCategory, notes? }  (the appointment's doctor)
exports.waive = asyncHandler(async (req, res) => {
  const appt = await loadAppointment(req, parseId(req.params.id, 'appointment ID'));
  onlyOwnDoctor(req, appt);
  const { reasonCategory, notes } = await readWaiverReason(req, appt);
  const reason = `${WAIVER_REASONS[reasonCategory]}${notes ? `: ${notes}` : ''}`;
  if (['paid', 'waived'].includes((currentPayment(appt.payments) || {}).status)) {
    throw new AppError(409, 'The booking fee for this appointment is already settled.', 'ALREADY_PAID');
  }
  let afterCommit = () => {};
  const payment = await sequelize.transaction(async (transaction) => {
    afterCommit = await closePendingOnline(appt, transaction);
    const p = await Payment.create({
      appointmentId: appt.id, method: 'waived', status: 'waived', amount: 0, recordedById: req.user.id, notes: reason.slice(0, 255), reasonCategory,
    }, { transaction });
    if (appt.holdExpiresAt) await appt.update({ holdExpiresAt: null }, { transaction });
    await audit({ actor: req.user, action: 'payment.waive', entity: 'Payment', entityId: p.id, summary: 'Booking fee waived', transaction });
    return p;
  });
  afterCommit();
  return created(res, publicPayment(payment), 'Booking fee waived');
});

// POST /api/payments/:id/refund  { reasonCategory?, notes? }  (the appointment's doctor)
// Due (clinic cancelled, or paid after the hold expired): no reason needed. Otherwise the doctor
// can still make an exception for a listed reason (medical emergency, typhoon...).
// Online: refunded through Xendit. Cash / GCash / bank: records that the clinic returned the money.
exports.refund = asyncHandler(async (req, res) => {
  const payment = await Payment.findByPk(parseId(req.params.id, 'payment ID'));
  if (!payment) throw new AppError(404, 'We could not find this payment.', 'NOT_FOUND');
  if (payment.status !== 'paid') throw new AppError(409, 'Only a paid deposit can be refunded.', 'NOT_REFUNDABLE');
  const appt = await loadAppointment(req, payment.appointmentId);
  onlyOwnDoctor(req, appt);
  const due = refundDue({ appointment: appt, payments: appt.payments });
  if (!due && !['cancelled', 'no_show', 'expired'].includes(appt.status)) {
    throw new AppError(409, 'The deposit stays with an active appointment and is deducted from the bill.', 'NOT_REFUNDABLE');
  }
  const { reasonCategory, notes } = await readWaiverReason(req, appt, { required: !due });
  let providerRefundId = null;
  if (payment.method === 'online') {
    if (!payment.providerPaymentId) throw new AppError(409, 'This online payment has no Xendit payment ID, so it must be refunded from the Xendit dashboard.', 'NOT_REFUNDABLE');
    const r = await xendit.refundPayment({ paymentId: payment.providerPaymentId, amountPesos: Number(payment.amount), reference: `SS-REFUND-P${payment.id}` });
    providerRefundId = r.id;
  }
  await payment.update({ status: 'refunded', refundedAt: new Date(), providerRefundId, notes: notes || payment.notes, reasonCategory: reasonCategory || payment.reasonCategory });
  await audit({ actor: req.user, action: 'payment.refund', entity: 'Payment', entityId: payment.id, summary: `Refunded ₱${payment.amount} (${payment.method})` });
  return ok(res, publicPayment(payment), payment.method === 'online' ? 'Refund sent through Xendit' : 'Refund recorded');
});

// ---- Report (lead doctor) -------------------------------------------------------------

// GET /api/payments?from=YYYY-MM-DD&to=YYYY-MM-DD
exports.report = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  if (from !== undefined && !isValidDateStr(from)) throw new AppError(400, 'Please enter a valid start date.', 'VALIDATION_ERROR');
  if (to !== undefined && !isValidDateStr(to)) throw new AppError(400, 'Please enter a valid end date.', 'VALIDATION_ERROR');
  const where = { status: { [Op.in]: ['paid', 'refunded', 'waived'] } };
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt[Op.gte] = dayRange(from)[0];
    if (to) where.createdAt[Op.lt] = dayRange(to)[1];
  }
  const rows = await Payment.findAll({
    where, order: [['createdAt', 'DESC']], limit: 500,
    include: [
      { model: Appointment, as: 'appointment', attributes: ['id', 'startAt', 'status'], include: [{ model: PatientRecord, as: 'patient', attributes: ['fullName'] }, { model: Service, as: 'service', attributes: ['name'] }] },
      { model: User, as: 'recordedBy', attributes: ['name'] },
    ],
  });
  const totals = { collected: 0, refunded: 0, byMethod: {} };
  rows.forEach((p) => {
    const amt = Number(p.amount);
    if (p.status === 'paid') {
      totals.collected += amt;
      totals.byMethod[p.method] = (totals.byMethod[p.method] || 0) + amt;
    }
    if (p.status === 'refunded') totals.refunded += amt;
  });
  totals.net = totals.collected; // refunded payments are no longer "paid", so collected is already net
  return ok(res, {
    totals,
    payments: rows.map((p) => ({
      ...publicPayment(p),
      patientName: p.appointment && p.appointment.patient ? p.appointment.patient.fullName : null,
      service: p.appointment && p.appointment.service ? p.appointment.service.name : null,
      appointmentDate: p.appointment ? manilaDate(p.appointment.startAt) : null,
      recordedBy: p.recordedBy ? p.recordedBy.name : null,
    })),
  });
});

exports.closePendingOnline = closePendingOnline;
