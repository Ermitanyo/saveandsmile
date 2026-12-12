// Pure permission matrix (no database). Every protected route asks `can(user, action)`.
// `user` needs { role } and, for doctors, { isLeadDoctor }.
//
// Roles: patient (also guardians), staff (front desk), doctor. One doctor is the lead doctor (owner).
const CLINIC = ['staff', 'doctor'];

const ACTIONS = {
  // Front desk and clinical work
  'appointments.manage': CLINIC,      // see all appointments, confirm, cancel for the clinic, reschedule, check in
  'appointments.start': ['doctor'],   // in_progress / completed
  'patients.view': CLINIC,
  'patients.edit': CLINIC,            // contact details and the medical / dental history form
  'guardians.verify': CLINIC,
  'patients.merge': CLINIC,
  'patients.import': CLINIC,          // import old records from a spreadsheet (CSV)           // merge two records of the same person (after checking their ID)
  'payments.record': CLINIC,          // cash or manual payment
  'payments.waive': ['doctor'],       // waive a forfeit, refund, allow a free reschedule
  'clinicalNotes.access': ['doctor'],
  'schedule.own': ['doctor'],         // own calendar and leave requests
  // Lead doctor only
  'accounts.manage': ['lead'],        // staff and doctor accounts
  'services.manage': ['lead'],        // services and prices
  'clinic.settings': ['lead'],        // clinic hours, holidays, booking rules, booking fee
  'leave.approve': ['lead'],          // approve doctors' leave, set regular duty days
  'reports.view': ['lead'],
  'audit.view': ['lead'],
  // Patients and guardians
  'booking.self': ['patient'],
  'family.manage': ['patient'],
};

function rolesOf(user) {
  if (!user) return [];
  const roles = [user.role];
  if (user.role === 'doctor' && user.isLeadDoctor) roles.push('lead');
  return roles;
}

function can(user, action) {
  const allowed = ACTIONS[action];
  if (!allowed) throw new Error(`Unknown permission: ${action}`);
  return rolesOf(user).some((r) => allowed.includes(r));
}

const isClinicRole = (user) => Boolean(user && CLINIC.includes(user.role));

// The list the frontend uses to decide which menus and buttons to show.
const permissionsFor = (user) => Object.keys(ACTIONS).filter((a) => can(user, a));

module.exports = { can, isClinicRole, permissionsFor, ACTIONS };
