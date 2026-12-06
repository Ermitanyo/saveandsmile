// Appointment lifecycle rules (services/statusRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const {
  checkTransition, allowedNextStatuses, canPatientReschedule, visitTiming, autoNoShowDue, countStrikes, strikeSummary, onlineBookingPaused,
} = require('../services/statusRules');

const settings = { cancellationCutoffHours: 24, graceMinutes: 15 };
const NOW = new Date('2026-11-02T10:00:00+08:00'); // Monday 10 AM Manila
const TODAY_2PM = '2026-11-02T06:00:00Z';
const NEXT_WEEK = '2026-11-09T06:00:00Z';
const adult = { birthDate: '1990-01-01' };
const minor = { birthDate: '2018-03-15' };
const appt = (over) => ({ status: 'confirmed', startAt: TODAY_2PM, patient: adult, guardianPresent: false, ...over });
const check = (a, to, role, now = NOW, actor = {}) => checkTransition({ appointment: a, to, role, settings, now, actor });
const at = (manila) => new Date(`2026-11-02T${manila}:00+08:00`); // a time today (Manila)

test('front desk checks in on the day; doctor starts and finishes', () => {
  assert.strictEqual(check(appt(), 'arrived', 'staff').ok, true);
  assert.strictEqual(check(appt({ status: 'arrived' }), 'in_progress', 'staff').status, 403);
  assert.strictEqual(check(appt({ status: 'arrived' }), 'in_progress', 'doctor').ok, true);
  assert.strictEqual(check(appt({ status: 'in_progress' }), 'completed', 'staff').status, 403);
  assert.strictEqual(check(appt({ status: 'in_progress' }), 'completed', 'doctor').ok, true);
  assert.strictEqual(check(appt(), 'completed', 'doctor').code, 'INVALID_TRANSITION'); // must arrive + start first
});

test('check-in only on the appointment day', () => {
  assert.strictEqual(check(appt({ startAt: NEXT_WEEK }), 'arrived', 'staff').code, 'NOT_TODAY');
});

test('a minor needs a guardian marked present before check-in and treatment', () => {
  assert.strictEqual(check(appt({ patient: minor }), 'arrived', 'staff').code, 'GUARDIAN_REQUIRED');
  assert.strictEqual(check(appt({ patient: minor, guardianPresent: true }), 'arrived', 'staff').ok, true);
  assert.strictEqual(check(appt({ status: 'arrived', patient: minor }), 'in_progress', 'doctor').code, 'GUARDIAN_REQUIRED');
  assert.strictEqual(check(appt({ status: 'arrived', patient: adult }), 'in_progress', 'doctor').ok, true);
});

test('patients cannot cancel at all; the clinic can; expired is set by the system only', () => {
  assert.deepStrictEqual(allowedNextStatuses({ appointment: appt({ startAt: NEXT_WEEK }), role: 'patient', settings, now: NOW }), []);
  assert.strictEqual(check(appt({ startAt: NEXT_WEEK }), 'cancelled', 'patient').status, 403);
  assert.strictEqual(check(appt({ status: 'pending' }), 'cancelled', 'patient').status, 403);
  assert.strictEqual(check(appt({ startAt: NEXT_WEEK }), 'cancelled', 'staff').ok, true);
  assert.strictEqual(check(appt({ status: 'pending' }), 'expired', 'staff').status, 403);
  assert.strictEqual(check(appt({ status: 'pending' }), 'expired', 'system').ok, true);
});

test('no-show only after the 15-minute grace period', () => {
  const visit = appt(); // 2:00 PM today
  assert.strictEqual(check(visit, 'no_show', 'staff', at('14:10')).code, 'TOO_EARLY');
  assert.strictEqual(check(visit, 'no_show', 'staff', at('14:15')).ok, true);
  assert.strictEqual(check(visit, 'no_show', 'patient', at('15:00')).status, 403);
  assert.strictEqual(check(visit, 'arrived', 'staff', at('16:00')).ok, true); // late arrivals can still be checked in
});

test('timeline label: upcoming, late (grace), overdue', () => {
  const t = (now, over) => visitTiming({ appointment: appt(over), settings, now });
  assert.strictEqual(t(at('13:00')), 'upcoming');
  assert.strictEqual(t(at('14:05')), 'late');
  assert.strictEqual(t(at('14:20')), 'overdue');
  assert.strictEqual(t(at('14:20'), { status: 'arrived' }), null);
  assert.strictEqual(t(at('14:20'), { startAt: NEXT_WEEK }), null);
});

test('automatic no-show only after closing time and the grace period', () => {
  const closingAt = at('20:00');
  assert.strictEqual(autoNoShowDue({ appointment: appt(), settings, now: at('19:59'), closingAt }), false);
  assert.strictEqual(autoNoShowDue({ appointment: appt(), settings, now: at('20:00'), closingAt }), true);
  assert.strictEqual(autoNoShowDue({ appointment: appt({ status: 'arrived' }), settings, now: at('20:00'), closingAt }), false);
});

test('undo no-show: lead doctor only, within 24 hours', () => {
  const missed = appt({ status: 'no_show', noShowAt: at('20:00').toISOString() });
  const nextDay = new Date(at('20:00').getTime() + 10 * 3600000);
  assert.strictEqual(check(missed, 'confirmed', 'doctor', nextDay, { isLeadDoctor: false }).code, 'LEAD_DOCTOR_ONLY');
  assert.strictEqual(check(missed, 'confirmed', 'doctor', nextDay, { isLeadDoctor: true }).ok, true);
  const tooLate = new Date(at('20:00').getTime() + 25 * 3600000);
  assert.strictEqual(check(missed, 'confirmed', 'doctor', tooLate, { isLeadDoctor: true }).code, 'TOO_LATE');
  assert.strictEqual(check(missed, 'confirmed', 'staff', nextDay).status, 403);
});

test('a walk-in request is accepted only by its own doctor', () => {
  const walkIn = appt({ status: 'pending', source: 'walk_in', doctorId: 7 });
  assert.strictEqual(check(walkIn, 'confirmed', 'doctor', NOW, { id: 8 }).code, 'DOCTOR_ONLY');
  assert.strictEqual(check(walkIn, 'confirmed', 'staff', NOW, { id: 3 }).code, 'DOCTOR_ONLY');
  assert.strictEqual(check(walkIn, 'confirmed', 'doctor', NOW, { id: 7 }).ok, true);
});

test('patient reschedule: free 24h+ before or within 1 hour of booking, at most twice', () => {
  const r = (over, now = NOW) => canPatientReschedule({
    appointment: appt({ startAt: NEXT_WEEK, createdAt: '2026-10-20T00:00:00Z', ...over }), settings, now,
  });
  assert.strictEqual(r({}).ok, true);
  assert.strictEqual(r({ patientRescheduleCount: 1 }).ok, true);
  assert.strictEqual(r({ patientRescheduleCount: 2 }).code, 'RESCHEDULE_LIMIT');
  assert.strictEqual(r({ startAt: TODAY_2PM }).code, 'RESCHEDULE_TOO_LATE'); // 4 hours away, booked long ago
  assert.strictEqual(r({ startAt: TODAY_2PM, createdAt: at('09:30').toISOString() }).ok, true); // booked 30 min ago, visit 4h away
  assert.strictEqual(r({ startAt: at('11:30').toISOString(), createdAt: at('09:30').toISOString() }).code, 'RESCHEDULE_TOO_LATE'); // under 2h away
  assert.strictEqual(r({ status: 'arrived' }).code, 'INVALID_TRANSITION');
  assert.strictEqual(r({ status: 'pending', holdExpiresAt: NEXT_WEEK }).code, 'NOT_PAID');
});

test('strikes: unexcused no-shows, expire after 12 months; 3 pauses online booking unless a doctor allows it', () => {
  const ns = (startAt, over) => ({ status: 'no_show', startAt, ...over });
  const list = [ns('2026-10-01T02:00:00Z'), ns('2026-09-01T02:00:00Z', { strikeWaived: true }), ns('2026-03-01T02:00:00Z'), { status: 'completed', startAt: '2026-10-05T02:00:00Z' }];
  assert.strictEqual(countStrikes(list, NOW), 2);       // March is still inside 12 months; the waived one does not count
  assert.strictEqual(countStrikes(list, NOW, 182), 1);  // only October is inside 6 months
  assert.strictEqual(countStrikes([ns('2025-10-01T02:00:00Z')], NOW), 0); // older than 12 months: expired
  assert.deepStrictEqual(strikeSummary({ appointments: [...list, ns('2026-10-20T02:00:00Z')], override: false, now: NOW }),
    { strikes: 3, recent: 2, warning: true, paused: true });
  assert.strictEqual(onlineBookingPaused({ strikes: 3, override: false }), true);
  assert.strictEqual(onlineBookingPaused({ strikes: 3, override: true }), false);
  assert.strictEqual(onlineBookingPaused({ strikes: 2, override: false }), false);
});
