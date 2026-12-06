// Appointment lifecycle rules (services/statusRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const { checkTransition, allowedNextStatuses, canPatientReschedule } = require('../services/statusRules');

const settings = { cancellationCutoffHours: 24 };
const NOW = new Date('2026-11-02T10:00:00+08:00'); // Monday 10 AM Manila
const TODAY_2PM = '2026-11-02T06:00:00Z';
const NEXT_WEEK = '2026-11-09T06:00:00Z';
const adult = { birthDate: '1990-01-01' };
const minor = { birthDate: '2018-03-15' };
const appt = (over) => ({ status: 'confirmed', startAt: TODAY_2PM, patient: adult, guardianPresent: false, ...over });
const check = (a, to, role) => checkTransition({ appointment: a, to, role, settings, now: NOW });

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

test('patients can only cancel; expired is set by the system only', () => {
  assert.deepStrictEqual(allowedNextStatuses({ appointment: appt({ startAt: NEXT_WEEK }), role: 'patient', settings, now: NOW }), ['cancelled']);
  assert.strictEqual(check(appt({ status: 'arrived' }), 'cancelled', 'patient').status, 403);
  assert.strictEqual(check(appt({ status: 'pending' }), 'expired', 'staff').status, 403);
  assert.strictEqual(check(appt({ status: 'pending' }), 'expired', 'system').ok, true);
  assert.strictEqual(check(appt({ startAt: NEXT_WEEK }), 'cancelled', 'patient').late, false);
});

test('patient may reschedule once, and only before the cutoff', () => {
  const r = (over) => canPatientReschedule({ appointment: appt({ startAt: NEXT_WEEK, ...over }), settings, now: NOW });
  assert.strictEqual(r({}).ok, true);
  assert.strictEqual(r({ patientRescheduleCount: 1 }).code, 'RESCHEDULE_LIMIT');
  assert.strictEqual(r({ startAt: TODAY_2PM }).code, 'RESCHEDULE_TOO_LATE');
  assert.strictEqual(r({ status: 'arrived' }).code, 'INVALID_TRANSITION');
});
