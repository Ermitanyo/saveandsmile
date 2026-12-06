// Pure appointment-status rules (no database), enforced by the backend.
//
// The life of an appointment:
//
//   pending ──confirm──> confirmed ──arrive──> arrived ──start──> in_progress ──finish──> completed
//      │                    │  ▲                  │
//      │                    │  └─ rescheduled ────┘ (moved to another time; same next steps as confirmed)
//      ├── cancelled  <─────┴── cancelled / no_show
//      └── expired    (booking fee not paid in time; set by the system only)
//
// "arrived" is recorded by the front desk (staff or doctor). Starting and finishing the treatment
// is for doctors only. For a minor, a parent or guardian must be marked present first.
const { manilaDate } = require('../utils/time');
const { guardianPresenceRequired } = require('./ageRules');

const CLINIC = ['staff', 'doctor'];
const EVERYONE = ['patient', 'staff', 'doctor'];

// from -> to -> roles that may perform it. "system" is the app itself (the hold-expiry sweep).
const TRANSITIONS = {
  pending: { confirmed: CLINIC, cancelled: EVERYONE, expired: ['system'] },
  confirmed: { arrived: CLINIC, no_show: CLINIC, cancelled: EVERYONE },
  rescheduled: { confirmed: CLINIC, arrived: CLINIC, no_show: CLINIC, cancelled: EVERYONE },
  arrived: { in_progress: ['doctor'], cancelled: CLINIC },
  in_progress: { completed: ['doctor'] },
  completed: {},
  cancelled: {},
  no_show: {},
  expired: {},
};

const ALL_STATUSES = Object.keys(TRANSITIONS);
// Statuses that can still be moved to another time.
const RESCHEDULABLE = ['pending', 'confirmed', 'rescheduled'];
// Patients may move their own appointment once, and only before the cancellation cutoff.
const PATIENT_RESCHEDULE_LIMIT = 1;

const hoursUntil = (appointment, now) => (new Date(appointment.startAt).getTime() - now.getTime()) / 3600000;

/** True when a patient cancelling now is "late" (inside the cutoff): the booking fee is not refunded. */
function isLateCancellation({ appointment, settings, now }) {
  if (appointment.status === 'pending') return false; // never confirmed: nothing was held for them
  return hoursUntil(appointment, now) < settings.cancellationCutoffHours;
}

const fail = (status, code, message) => ({ ok: false, status, code, message });

/**
 * Decide whether `role` may move an appointment to `to` right now.
 * `appointment.patient.birthDate` is used for the guardian rule (minors).
 * Returns { ok: true, late? } or { ok: false, status, code, message }.
 */
function checkTransition({ appointment, to, role, settings, now }) {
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

  // The patient arrives, starts or misses the visit on the day itself (or later, for no-show).
  if ((to === 'arrived' || to === 'in_progress') && apptDay !== today) {
    return fail(409, 'NOT_TODAY', 'Check-in and treatment can only be recorded on the day of the appointment');
  }
  if (to === 'no_show' && apptDay > today) {
    return fail(409, 'TOO_EARLY', 'A no-show can only be recorded on or after the appointment day');
  }

  // A minor is not checked in or treated without a parent or guardian present.
  if (to === 'arrived' || to === 'in_progress') {
    const birthDate = appointment.patient ? appointment.patient.birthDate : null;
    if (guardianPresenceRequired({ birthDate, today }) && !appointment.guardianPresent) {
      return fail(409, 'GUARDIAN_REQUIRED', 'This patient is a minor. Mark the parent or guardian as present first.');
    }
  }

  if (to === 'cancelled' && role === 'patient') {
    return { ok: true, late: isLateCancellation({ appointment, settings, now }) };
  }
  return { ok: true };
}

/**
 * May the patient (or their guardian) move this appointment to another time themselves?
 * Returns { ok: true } or { ok: false, code, message }.
 */
function canPatientReschedule({ appointment, settings, now }) {
  if (!RESCHEDULABLE.includes(appointment.status)) {
    return { ok: false, code: 'INVALID_TRANSITION', message: `A ${appointment.status} appointment cannot be moved` };
  }
  if ((appointment.patientRescheduleCount || 0) >= PATIENT_RESCHEDULE_LIMIT) {
    return { ok: false, code: 'RESCHEDULE_LIMIT', message: 'You already moved this appointment once. Please contact the clinic to change it again.' };
  }
  if (hoursUntil(appointment, now) < settings.cancellationCutoffHours) {
    return {
      ok: false, code: 'RESCHEDULE_TOO_LATE',
      message: `Appointments can only be moved online at least ${settings.cancellationCutoffHours} hours before. Please contact the clinic.`,
    };
  }
  return { ok: true };
}

// Statuses the given role could choose right now (used to draw buttons in the UI).
function allowedNextStatuses({ appointment, role, settings, now }) {
  return Object.keys(TRANSITIONS[appointment.status] || {}).filter(
    (to) => checkTransition({ appointment, to, role, settings, now }).ok
  );
}

module.exports = {
  TRANSITIONS, ALL_STATUSES, RESCHEDULABLE, PATIENT_RESCHEDULE_LIMIT,
  checkTransition, allowedNextStatuses, isLateCancellation, canPatientReschedule,
};
