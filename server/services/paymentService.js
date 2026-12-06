// Booking-fee payments: connects Xendit to appointments.
//
// The online flow:
//   1. A patient books -> appointment "pending" + holdExpiresAt (30 min) + Payment "pending".
//   2. We create a Xendit payment page (a "payment session") and send the patient there.
//   3. Paid -> Payment "paid", appointment "confirmed" (the fee confirms the booking).
//      We learn this from the webhook (deployed app) OR by asking Xendit when the patient
//      comes back / before releasing a hold (works on localhost too, where webhooks cannot arrive).
//   4. Not paid in time -> appointment "expired", the time slot is free again.
const { Op } = require('sequelize');
const config = require('../config');
const { sequelize, Appointment, Payment, Service } = require('../models');
const xendit = require('./xenditClient');
const { amountMatches, canUseReturnUrls } = require('./paymentRules');
const { notifyPatient } = require('./notificationService');
const { audit } = require('./auditService');

/** Creates the Xendit payment page for a pending online payment and stores its id and URL. */
async function startCheckout({ payment, appointment, serviceName }) {
  const base = config.xendit.publicUrl;
  const links = canUseReturnUrls(base); // Xendit needs https; on localhost the patient returns by themselves
  const session = await xendit.createCheckout({
    amountPesos: Number(payment.amount),
    description: `Save & Smile booking fee: ${serviceName}`,
    reference: `SS-APPT-${appointment.id}-P${payment.id}`,
    successUrl: links ? `${base}/payment/success?payment=${payment.id}` : null,
    cancelUrl: links ? `${base}/payment/cancelled?payment=${payment.id}` : null,
    metadata: { paymentId: payment.id, appointmentId: appointment.id },
  });
  await payment.update({ checkoutSessionId: session.id, checkoutUrl: session.checkoutUrl });
  return session.checkoutUrl;
}

/**
 * Records a successful online payment exactly once (safe to call many times for the same payment:
 * from the webhook, the success page and the hold sweep).
 * Returns a short outcome string for logs.
 */
async function markOnlinePaid({ paymentId, providerPaymentId, paidPesos }) {
  let notify = null;
  const outcome = await sequelize.transaction(async (transaction) => {
    const payment = await Payment.findByPk(paymentId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!payment) return 'unknown payment';
    if (payment.status === 'paid') return 'already paid';
    if (!amountMatches({ expectedPesos: payment.amount, paidPesos })) {
      await payment.update({ status: 'failed', notes: `Amount mismatch: Xendit reports ₱${paidPesos}` }, { transaction });
      return 'amount mismatch';
    }
    // Lock the appointment row alone (PostgreSQL cannot lock rows across an outer join), then read the service.
    const appointment = await Appointment.findByPk(payment.appointmentId, { transaction, lock: transaction.LOCK.UPDATE });
    const service = await Service.findByPk(appointment.serviceId, { attributes: ['name'], transaction });
    const late = appointment.status !== 'pending'; // e.g. the hold already expired or it was cancelled
    await payment.update({
      status: 'paid', paidAt: new Date(), providerPaymentId,
      notes: late ? `Paid after the booking became "${appointment.status}". Refund or rebook.` : payment.notes,
    }, { transaction });
    if (!late) {
      await appointment.update({ status: 'confirmed', holdExpiresAt: null }, { transaction });
      notify = { appointment, serviceName: service.name };
    }
    await audit({ actor: null, action: 'payment.paid', entity: 'Payment', entityId: payment.id, summary: `Online booking fee paid${late ? ' (late)' : ''}`, transaction });
    return late ? 'paid late (refund due)' : 'paid';
  });
  if (notify) {
    await notifyPatient({ ...notify, status: 'paid' });
    await notifyPatient({ ...notify, status: 'confirmed' });
  }
  return outcome;
}

/** Asks Xendit about one pending online payment and records it if it was paid. */
async function refreshFromProvider(payment) {
  if (payment.status !== 'pending' || payment.method !== 'online' || !payment.checkoutSessionId) return payment.status;
  const summary = await xendit.retrieveCheckout(payment.checkoutSessionId);
  if (summary.paid) await markOnlinePaid({ paymentId: payment.id, providerPaymentId: summary.paymentId, paidPesos: summary.amountPesos });
  await payment.reload();
  return payment.status;
}

/**
 * Releases unpaid online bookings whose hold time is over. Runs every minute (server.js).
 * Before releasing, it double-checks with Xendit in case the payment went through but the
 * webhook did not arrive.
 */
async function expireHolds(now = new Date()) {
  const due = await Appointment.findAll({
    where: { status: 'pending', holdExpiresAt: { [Op.lte]: now } },
    include: [{ model: Service, as: 'service' }, { model: Payment, as: 'payments' }],
    limit: 50,
  });
  let expired = 0;
  for (const appt of due) {
    const pending = appt.payments.filter((p) => p.status === 'pending' && p.method === 'online');
    try {
      let paid = false;
      for (const p of pending) {
        if (xendit.isConfigured() && p.checkoutSessionId && (await refreshFromProvider(p)) === 'paid') paid = true;
      }
      if (paid) continue;
    } catch (e) {
      console.warn(`[payments] could not check appointment ${appt.id} with Xendit; will retry: ${e.message}`);
      continue; // do not release a slot we could not verify
    }
    const changed = await sequelize.transaction(async (transaction) => {
      const fresh = await Appointment.findByPk(appt.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (fresh.status !== 'pending' || !fresh.holdExpiresAt || fresh.holdExpiresAt > now) return false;
      await fresh.update({ status: 'expired', cancelledBy: 'system', cancelledAt: now, holdExpiresAt: null }, { transaction });
      await Payment.update({ status: 'expired' }, { where: { appointmentId: appt.id, status: 'pending' }, transaction });
      await audit({ actor: null, action: 'appointment.expired', entity: 'Appointment', entityId: appt.id, summary: 'Booking fee not paid in time; slot released', transaction });
      return true;
    });
    if (!changed) continue;
    expired += 1;
    await notifyPatient({ appointment: appt, serviceName: appt.service.name, status: 'expired' });
    // Close the Xendit page so it cannot be paid any more (best effort).
    for (const p of pending) {
      if (p.checkoutSessionId) xendit.expireCheckout(p.checkoutSessionId).catch(() => {});
    }
  }
  return expired;
}

module.exports = { startCheckout, markOnlinePaid, refreshFromProvider, expireHolds };
