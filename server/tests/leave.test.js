// Doctors' leave rules (services/leaveRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const { checkLeave, leaveOn, leavesOverlap, autoApproved } = require('../services/leaveRules');

const today = '2026-12-06';

test('leave request checks: dates, part-day times', () => {
  assert.strictEqual(checkLeave({ startDate: '2026-12-10', allDay: true, today }).ok, true);
  assert.strictEqual(checkLeave({ startDate: '2026-12-01', allDay: true, today }).errors.startDate, 'Choose today or a future date');
  assert.ok(checkLeave({ startDate: '2026-12-10', endDate: '2026-12-09', allDay: true, today }).errors.endDate);
  assert.ok(checkLeave({ startDate: '2026-12-10', endDate: '2027-03-01', allDay: true, today }).errors.endDate); // too long
  assert.ok(checkLeave({ startDate: '2026-12-10', endDate: '2026-12-11', allDay: false, startTime: '09:00', endTime: '13:00', today }).errors.endDate);
  assert.ok(checkLeave({ startDate: '2026-12-10', allDay: false, startTime: '13:00', endTime: '09:00', today }).errors.endTime);
  assert.deepStrictEqual(checkLeave({ startDate: '2026-12-10', allDay: false, startTime: '13:00', endTime: '20:00', today }).value,
    { startDate: '2026-12-10', endDate: '2026-12-10', allDay: false, startTime: '13:00', endTime: '20:00' });
});

test('only approved leave counts; whole days block the day, part days become windows', () => {
  const leaves = [
    { status: 'approved', startDate: '2026-12-10', endDate: '2026-12-12', allDay: true },
    { status: 'approved', startDate: '2026-12-15', endDate: '2026-12-15', allDay: false, startTime: '09:00', endTime: '13:00' },
    { status: 'pending', startDate: '2026-12-20', endDate: '2026-12-20', allDay: true },
    { status: 'rejected', startDate: '2026-12-21', endDate: '2026-12-21', allDay: true },
  ];
  assert.strictEqual(leaveOn(leaves, '2026-12-11').offAllDay, true);
  assert.deepStrictEqual(leaveOn(leaves, '2026-12-15'), { offAllDay: false, windows: [{ start: '09:00', end: '13:00' }] });
  assert.deepStrictEqual(leaveOn(leaves, '2026-12-20'), { offAllDay: false, windows: [] }); // pending: still bookable
  assert.strictEqual(leaveOn(leaves, '2026-12-21').offAllDay, false);
});

test('overlapping requests and auto-approval for the lead doctor', () => {
  const day = (over) => ({ startDate: '2026-12-10', endDate: '2026-12-10', allDay: false, startTime: '09:00', endTime: '13:00', ...over });
  assert.strictEqual(leavesOverlap(day(), day({ startTime: '12:00', endTime: '15:00' })), true);
  assert.strictEqual(leavesOverlap(day(), day({ startTime: '13:00', endTime: '20:00' })), false); // morning + afternoon
  assert.strictEqual(leavesOverlap(day(), { startDate: '2026-12-09', endDate: '2026-12-12', allDay: true }), true);
  assert.strictEqual(autoApproved({ actor: { isLeadDoctor: true } }), true);
  assert.strictEqual(autoApproved({ actor: { isLeadDoctor: false } }), false);
});
