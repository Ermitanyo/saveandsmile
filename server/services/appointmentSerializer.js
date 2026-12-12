const { manilaDate, manilaTime } = require('../utils/time');
const { allowedNextStatuses, canPatientReschedule, visitTiming, RESCHEDULABLE } = require('./statusRules');
const { isClinicRole } = require('./permissions');
const config = require('../config');
const { feeStatus, currentPayment, refundDue, isHoldExpired } = require('./paymentRules');
const { guardianPresenceRequired, isMinor } = require('./ageRules');
const { bookingLink, needsGuardianVerification, NEEDS_AUTHORIZATION } = require('./guardianRules');
const { makeCheckinCode } = require('./checkinCode');

// Turns an Appointment (with patient, doctor and service loaded) into the JSON the frontend uses.
// Adds clinic-local date/time strings and the actions this viewer is allowed to take,
// so the frontend never has to guess the rules.
function serializeAppointment(appointment, viewer, settings, now = new Date()) {
  const a = appointment.toJSON();
  const start = new Date(a.startAt);
  const end = new Date(a.endAt);
  const clinic = isClinicRole(viewer);

  const out = {
    ...a,
    date: manilaDate(start),
    startTime: manilaTime(start),
    endTime: manilaTime(end),
    doctorName: a.doctor && a.doctor.doctorProfile ? a.doctor.doctorProfile.displayName : null,
    patientName: a.patient ? a.patient.fullName : null,
    allowedStatuses: allowedNextStatuses({
      appointment: a, role: viewer.role, settings, now, actor: { id: viewer.id, isLeadDoctor: Boolean(viewer.isLeadDoctor) },
    }),
    // Today's active visits: 'upcoming' | 'late' (inside the grace period) | 'overdue' | null
    timing: visitTiming({ appointment: a, settings, now }),
  };
  // Rescheduling: the clinic any time it is still active; the patient inside the free windows.
  if (clinic) {
    out.canReschedule = RESCHEDULABLE.includes(a.status);
  } else {
    const r = canPatientReschedule({ appointment: a, settings, now });
    out.canReschedule = r.ok;
    out.rescheduleNote = r.ok ? null : r.message; // e.g. "less than 24 hours away: please call the clinic"
  }
  // Booking fee summary (the full payment list is only for the clinic).
  const payments = a.payments || [];
  const current = currentPayment(payments);
  out.fee = {
    status: feeStatus(payments), // paid | pending | refunded | none
    amount: current ? current.amount : null,
    method: current ? current.method : null,
    paymentId: current ? current.id : null,
    // A patient can pay online while the booking is on hold and the hold has not run out.
    canPayOnline: a.status === 'pending' && Boolean(a.holdExpiresAt) && !isHoldExpired({ holdExpiresAt: a.holdExpiresAt, now }),
    holdExpiresAt: a.holdExpiresAt,
    refundDue: refundDue({ appointment: a, payments }),
  };
  // The appointment's own doctor decides waivers, refund exceptions and excusing a no-show.
  const ownDoctor = viewer.role === 'doctor' && viewer.id === a.doctorId;
  out.canWaive = ownDoctor;
  out.canExcuseNoShow = ownDoctor && a.status === 'no_show' && !a.strikeWaived;
  // Front-desk call log summary (clinic only).
  if (clinic) {
    const calls = (a.contactLogs || []).slice().sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt));
    out.callCount = calls.length;
    out.lastCall = calls[0] || null;
  }
  delete out.contactLogs;
  // Clinic: is a parent/guardian needed at check-in? (minor patient, not yet marked present)
  if (clinic && a.patient) {
    out.needsGuardian = guardianPresenceRequired({ birthDate: a.patient.birthDate, today: manilaDate(now) }) && !a.guardianPresent;
    // Booked online by a parent/guardian the clinic has not verified yet: check their documents at check-in.
    const link = bookingLink(a.patient.guardianships, a.bookedById);
    out.needsGuardianVerification = needsGuardianVerification({ birthDate: a.patient.birthDate, dependentAdult: a.patient.dependentAdult, link, today: manilaDate(now) });
    out.bookingGuardianRelationship = link ? link.relationship : null;
    out.patientIsMinor = isMinor(a.patient.birthDate, manilaDate(now));
    // "Pending verification": the front desk checks a valid ID at check-in.
    out.patientIdentityVerified = Boolean(a.patient.identityVerifiedAt);
    out.needsAuthorizationLetter = Boolean(link && out.patientIsMinor && NEEDS_AUTHORIZATION.includes(link.relationship));
  }
  if (a.patient) delete out.patient.guardianships;
  // Patient: the QR code to show at the front desk, for confirmed visits.
  if (!clinic && ['confirmed', 'rescheduled'].includes(a.status) && config.jwt.secret) {
    out.checkinCode = makeCheckinCode(a.id, config.jwt.secret);
  }
  if (!clinic) delete out.payments;
  delete out.doctor; // only the display name is needed
  if (!clinic) delete out.staffNotes; // front-desk notes are hidden from patients
  return out;
}

const appointmentIncludes = (models) => [
  {
    model: models.PatientRecord, as: 'patient',
    attributes: ['id', 'fullName', 'birthDate', 'phone', 'userId', 'guardianName', 'guardianRelationship', 'guardianPhone', 'dependentAdult', 'identityVerifiedAt'],
    // Guardian links: is the account that booked a child verified by the clinic yet?
    include: [{ model: models.Guardianship, as: 'guardianships', attributes: ['id', 'accountUserId', 'relationship', 'verifiedAt', 'active'], required: false }],
  },
  {
    model: models.User, as: 'doctor', attributes: ['id'],
    include: [{ model: models.DoctorProfile, as: 'doctorProfile', attributes: ['displayName'] }],
  },
  { model: models.Service, as: 'service', attributes: ['id', 'name', 'durationMinutes'] },
  { model: models.Payment, as: 'payments', attributes: ['id', 'method', 'status', 'amount', 'reference', 'paidAt', 'refundedAt', 'createdAt', 'reasonCategory'] },
  { model: models.ContactLog, as: 'contactLogs', attributes: ['id', 'outcome', 'etaMinutes', 'note', 'createdAt'] },
];

module.exports = { serializeAppointment, appointmentIncludes };
