// Phase 1 rules: per-doctor availability, "first available" and the permission matrix. No database.
const test = require('node:test');
const assert = require('node:assert');
const T = require('../utils/time');
const { computeSlots, effectiveSchedule, mergeDoctorSlots, chooseDoctor } = require('../services/slotEngine');
const { can, permissionsFor } = require('../services/permissions');

const settings = { slotIntervalMinutes: 30, minNoticeHours: 2, maxAdvanceDays: 60 };
const NOW = new Date('2026-11-02T00:00:00+08:00');
const clinicDay = { isOpen: true, openTime: '09:00:00', closeTime: '20:00:00', breakStart: null, breakEnd: null };

test('a doctor is bookable only inside both the clinic hours and the doctor\'s own hours', () => {
  const doctorDay = { isOpen: true, openTime: '08:00', closeTime: '17:00', breakStart: '12:00', breakEnd: '13:00' };
  const eff = effectiveSchedule(clinicDay, doctorDay);
  assert.deepStrictEqual(eff, { isOpen: true, openTime: '09:00', closeTime: '17:00', breaks: [{ start: '12:00', end: '13:00' }] });
  assert.strictEqual(effectiveSchedule(clinicDay, { ...doctorDay, isOpen: false }).isOpen, false);
  assert.strictEqual(effectiveSchedule({ ...clinicDay, isOpen: false }, doctorDay).isOpen, false);
  assert.strictEqual(effectiveSchedule(clinicDay, undefined).isOpen, false); // no hours saved = not working
  // Doctor works only after the clinic closes: no overlap at all
  assert.strictEqual(effectiveSchedule(clinicDay, { isOpen: true, openTime: '20:00', closeTime: '22:00' }).isOpen, false);
});

test('clinic break and doctor break both remove slots', () => {
  const eff = effectiveSchedule({ ...clinicDay, breakStart: '15:00', breakEnd: '15:30' }, { isOpen: true, openTime: '09:00', closeTime: '17:00', breakStart: '12:00', breakEnd: '13:00' });
  const times = computeSlots({
    date: '2026-11-03', durationMinutes: 30, schedule: eff, isBlocked: false, appointments: [], settings, now: NOW,
  }).map((s) => s.startTime);
  assert.ok(!times.includes('12:00') && !times.includes('12:30') && !times.includes('15:00'));
  assert.ok(times.includes('11:30') && times.includes('13:00') && times.includes('15:30'));
  assert.strictEqual(times[times.length - 1], '16:30');
});

test('first available merges doctors per start time and lists who is free', () => {
  const s = (t) => ({ startTime: t, endTime: '', startAt: '', endAt: '' });
  const merged = mergeDoctorSlots([
    { doctorId: 1, slots: [s('09:00'), s('09:30')] },
    { doctorId: 2, slots: [s('09:30'), s('10:00')] },
  ]);
  assert.deepStrictEqual(merged.map((m) => [m.startTime, m.doctorIds]), [['09:00', [1]], ['09:30', [1, 2]], ['10:00', [2]]]);
});

test('first available prefers the doctor with the fewest bookings that day, then the lower id', () => {
  assert.strictEqual(chooseDoctor([{ doctorId: 1, bookingsThatDay: 4 }, { doctorId: 2, bookingsThatDay: 1 }]), 2);
  assert.strictEqual(chooseDoctor([{ doctorId: 5, bookingsThatDay: 2 }, { doctorId: 3, bookingsThatDay: 2 }]), 3);
  assert.strictEqual(chooseDoctor([]), null);
});

test('overlaps are per doctor: another doctor\'s appointment does not block this doctor', () => {
  // The DB wrapper passes only THIS doctor's appointments to computeSlots.
  const own = [{ startAt: T.toInstant('2026-11-03', '10:00'), endAt: T.toInstant('2026-11-03', '11:00') }];
  const base = { date: '2026-11-03', durationMinutes: 60, schedule: { ...clinicDay }, isBlocked: false, settings, now: NOW };
  assert.ok(!computeSlots({ ...base, appointments: own }).map((x) => x.startTime).includes('10:00'));
  assert.ok(computeSlots({ ...base, appointments: [] }).map((x) => x.startTime).includes('10:00'));
});

test('permission matrix: staff, associate doctor and lead doctor', () => {
  const staff = { role: 'staff' };
  const associate = { role: 'doctor', isLeadDoctor: false };
  const lead = { role: 'doctor', isLeadDoctor: true };
  const patient = { role: 'patient' };

  assert.ok(can(staff, 'appointments.manage') && can(staff, 'patients.edit') && can(staff, 'payments.record'));
  assert.ok(!can(staff, 'clinicalNotes.access') && !can(staff, 'services.manage') && !can(staff, 'accounts.manage'));
  assert.ok(!can(staff, 'payments.waive') && !can(staff, 'appointments.start'));

  assert.ok(can(associate, 'clinicalNotes.access') && can(associate, 'schedule.own') && can(associate, 'payments.waive'));
  assert.ok(can(associate, 'appointments.manage')); // a doctor can do everything staff can
  assert.ok(!can(associate, 'accounts.manage') && !can(associate, 'clinic.settings') && !can(associate, 'reports.view'));

  ['accounts.manage', 'services.manage', 'clinic.settings', 'reports.view', 'clinicalNotes.access'].forEach((a) => assert.ok(can(lead, a), a));

  assert.ok(can(patient, 'booking.self') && !can(patient, 'patients.view') && !can(patient, 'appointments.manage'));
  assert.ok(permissionsFor(staff).includes('patients.view'));
  assert.throws(() => can(staff, 'no.such.permission'));
});
