// Pure appointment-status rules (no database), enforced by the backend.
//
// The life of an appointment:
//
//   pending ──confirm──> confirmed ──arrive──> arrived ──start──> in_progress ──finish──> completed
//      │                    │  ▲                  │
//      │                    │  └─ rescheduled ────┘ (moved to another time; same next steps as confirmed)
//      ├── cancelled  <─────┴── cancelled (clinic only) / no_show (after the grace period)
//      └── expired    (deposit not paid in time; set by the system only)
//
// "arrived" is recorded by the front desk (staff or doctor). Starting and finishing the treatment
// is for doctors only. For a minor, a parent or guardian must be marked present first.
const { manilaDate } = require('../utils/time');
const { guardianPresenceRequired } = require('./ageRules');

const CLINIC = ['staff', 'doctor'];

// from -> to -> roles that may perform it. "system" is the app itself (hold expiry, closing-time sweep).
// Patients never cancel: the clinic policy is "reschedule yes, cancel no" (the deposit is kept).
// The clinic can still cancel, either because the patient asked (deposit kept) or because the
// clinic cannot proceed (deposit refunded).
const TRANSITIONS = {
  pending: { confirmed: CLINIC, cancelled: CLINIC, expired: ['system'] },
  confirmed: { arrived: CLINIC, no_show: [...CLINIC, 'system'], cancelled: CLINIC },
  rescheduled: { confirmed: CLINIC, arrived: CLINIC, no_show: [...CLINIC, 'system'], cancelled: CLINIC },
  arrived: { in_progress: ['doctor'], cancelled: CLINIC },
  in_progress: { completed: ['doctor'] },
  completed: {},
  cancelled: {},
  no_show: { confirmed: ['doctor'] }, // "undo no-show": lead doctor only, within 24 hours
  expired: {},
};

const ALL_STATUSES = Object.keys(TRANSITIONS);
// Statuses that can still be moved to another time.
const RESCHEDULABLE = ['pending', 'confirmed', 'rescheduled'];

// Patient self-reschedule policy (see canPatientReschedule).
const PATIENT_RESCHEDULE_LIMIT = 2;            // free moves per appointment
const CHANGE_MIND_MINUTES = 60;                // "changed my mind" window right after booking...
const CHANGE_MIND_MIN_HOURS_BEFORE = 2;        // ...only if the visit is still this far away
const UNDO_NO_SHOW_HOURS = 24;

const hoursUntil = (appointment, now) => (new Date(appointment.startAt).getTime() - now.getTime()) / 3600000;
const graceEnd = (appointment, settings) => new Date(new Date(appointment.startAt).getTime() + (settings.graceMinutes || 0) * 60000);

const fail = (status, code, message) => ({ ok: false, status, code, message });

/**
 * Decide whether `role` may move an appointment to `to` right now.
 * `actor` ({ id, isLeadDoctor }) is needed for doctor-only steps (walk-in accept, undo no-show).
 * `appointment.patient.birthDate` is used for the guardian rule (minors).
 * Returns { ok: true } or { ok: false, status, code, message }.
 */
function checkTransition({ appointment, to, role, settings, now, actor = {} }) {
  const from = appointment.status;
  if (!ALL_STATUSES.includes(to)) return fail(400, 'INVALID_STATUS', 'Unknown appointment status');

  const roles = TRANSITIONS[from] && TRANSITIONS[from][to];
  if (!roles) {
    const label = (s) => s.replace('_', ' ');
    return fail(409, 'INVALID_TRANSITION', `This appointment is ${label(from)}, so it cannot be marked as ${label(to)}. Please refresh the page.`);
  }
  if (!roles.includes(role)) return fail(403, 'FORBIDDEN_TRANSITION', 'You are not allowed to make this change');

  const today = manilaDate(now);
  const apptDay = manilaDate(new Date(appointment.startAt));

  // A walk-in request is accepted by the doctor it was sent to.
  if (from === 'pending' && to === 'confirmed' && appointment.source === 'walk_in' && actor.id !== appointment.doctorId) {
    return fail(403, 'DOCTOR_ONLY', 'Only the doctor this walk-in was sent to can accept it.');
  }
  // Undo a no-show (marked by mistake, or the patient turned up late): lead doctor, within 24 hours.
  if (from === 'no_show') {
    if (!actor.isLeadDoctor) return fail(403, 'LEAD_DOCTOR_ONLY', 'Only the lead doctor can undo a no-show.');
    const at = appointment.noShowAt ? new Date(appointment.noShowAt) : null;
    if (!at || now.getTime() - at.getTime() > UNDO_NO_SHOW_HOURS * 3600000) {
      return fail(409, 'TOO_LATE', 'A no-show can only be undone within 24 hours.');
    }
  }

  // The patient arrives and is treated on the day itself.
  if ((to === 'arrived' || to === 'in_progress') && apptDay !== today) {
    return fail(409, 'NOT_TODAY', 'Check-in and treatment can only be recorded on the day of the appointment');
  }
  // No-show only after the grace period (e.g. 1:00 PM visit + 15 minutes = from 1:15 PM).
  if (to === 'no_show' && now < graceEnd(appointment, settings)) {
    return fail(409, 'TOO_EARLY', `A no-show can only be recorded after the ${settings.graceMinutes}-minute grace period.`);
  }

  // A minor is not checked in or treated without a parent or guardian present.
  if (to === 'arrived' || to === 'in_progress') {
    const birthDate = appointment.patient ? appointment.patient.birthDate : null;
    if (guardianPresenceRequired({ birthDate, today }) && !appointment.guardianPresent) {
      return fail(409, 'GUARDIAN_REQUIRED', 'This patient is a minor. Mark the parent or guardian as present first.');
    }
  }
  return { ok: true };
}

/**
 * May the patient (or their guardian) move this appointment themselves?
 * Free (deposit moves along) when: at least `cancellationCutoffHours` (24) before the visit, OR
 * within 60 minutes after booking while the visit is still 2+ hours away. At most 2 times.
 * Inside 24 hours, changes go through the clinic (phone).
 */
function canPatientReschedule({ appointment, settings, now }) {
  if (!RESCHEDULABLE.includes(appointment.status)) {
    return { ok: false, code: 'INVALID_TRANSITION', message: `A ${appointment.status.replace('_', ' ')} appointment cannot be moved.` };
  }
  if (appointment.status === 'pending' && appointment.holdExpiresAt) {
    return { ok: false, code: 'NOT_PAID', message: 'Pay the deposit first; you can change the time after that.' };
  }
  if ((appointment.patientRescheduleCount || 0) >= PATIENT_RESCHEDULE_LIMIT) {
    return { ok: false, code: 'RESCHEDULE_LIMIT', message: `You already moved this appointment ${PATIENT_RESCHEDULE_LIMIT} times. Please call the clinic to change it again.` };
  }
  const hours = hoursUntil(appointment, now);
  const minutesSinceBooking = (now.getTime() - new Date(appointment.createdAt).getTime()) / 60000;
  const justBooked = minutesSinceBooking <= CHANGE_MIND_MINUTES && hours >= CHANGE_MIND_MIN_HOURS_BEFORE;
  if (hours >= settings.cancellationCutoffHours || justBooked) return { ok: true };
  return {
    ok: false, code: 'RESCHEDULE_TOO_LATE',
    message: `Your visit is less than ${settings.cancellationCutoffHours} hours away, so it can no longer be changed online. Please call the clinic.`,
  };
}

/**
 * Label for today's active visits on the clinic screens (not a status):
 *   'upcoming' before the start time, 'late' during the grace period, 'overdue' after it.
 */
function visitTiming({ appointment, settings, now }) {
  if (!['confirmed', 'rescheduled'].includes(appointment.status)) return null;
  if (manilaDate(new Date(appointment.startAt)) !== manilaDate(now)) return null;
  if (now < new Date(appointment.startAt)) return 'upcoming';
  return now < graceEnd(appointment, settings) ? 'late' : 'overdue';
}

/**
 * Closing-time sweep: an active visit nobody checked in or marked becomes a no-show once the
 * grace period is over AND the clinic has closed for that day (`closingAt`, a Date).
 */
function autoNoShowDue({ appointment, settings, now, closingAt }) {
  if (!['confirmed', 'rescheduled'].includes(appointment.status)) return false;
  return now >= graceEnd(appointment, settings) && now >= closingAt;
}

/**
 * Strikes = no-shows a doctor did not excuse. A strike expires after 12 months (`days` = 365).
 * Staff see a warning from 2 strikes in 6 months (`days` = 182).
 */
function countStrikes(appointments, now, days = 365) {
  const since = now.getTime() - days * 24 * 3600000;
  return appointments.filter((a) => a.status === 'no_show' && !a.strikeWaived && new Date(a.startAt).getTime() >= since).length;
}

/** Summary for the clinic screens: { strikes, recent, warning, paused }. */
function strikeSummary({ appointments, override, now }) {
  const strikes = countStrikes(appointments, now);
  const recent = countStrikes(appointments, now, 182);
  return { strikes, recent, warning: recent >= 2, paused: onlineBookingPaused({ strikes, override }) };
}

/** 3 or more strikes: online booking pauses (book by phone) unless a doctor allowed it again. */
const onlineBookingPaused = ({ strikes, override }) => strikes >= 3 && !override;

// Statuses the given role could choose right now (used to draw buttons in the UI).
function allowedNextStatuses({ appointment, role, settings, now, actor }) {
  return Object.keys(TRANSITIONS[appointment.status] || {}).filter(
    (to) => checkTransition({ appointment, to, role, settings, now, actor }).ok
  );
}

module.exports = {
  TRANSITIONS, ALL_STATUSES, RESCHEDULABLE, PATIENT_RESCHEDULE_LIMIT,
  checkTransition, allowedNextStatuses, canPatientReschedule, visitTiming, autoNoShowDue, countStrikes, strikeSummary, onlineBookingPaused,
};
