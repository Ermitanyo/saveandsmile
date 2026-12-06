// Appointment emails and reminder timing (services/emailTemplates.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const { appointmentEmail, isReminderDue } = require('../services/emailTemplates');

const d = {
  serviceName: 'Dental Consultation', doctorName: 'Dr. Palacios (demo)', dateText: 'Thu, Dec 10, 2026', timeText: '10:00 AM',
  appUrl: 'https://clinic.example', patientName: null,
};

test('each step of a booking has its own email', () => {
  assert.match(appointmentEmail('pending', d).subject, /waiting for clinic approval/);
  assert.match(appointmentEmail('pending', { ...d, awaitingPayment: true, holdUntilText: '6:30 PM' }).text, /until 6:30 PM/);
  assert.match(appointmentEmail('confirmed', d).subject, /confirmed/i);
  assert.match(appointmentEmail('rescheduled', d).subject, /moved/);
  assert.match(appointmentEmail('cancelled', { ...d, declined: true, reason: 'Doctor unavailable' }).text, /could not accept.*Doctor unavailable/);
  assert.match(appointmentEmail('reminder', d).subject, /Reminder/);
  assert.strictEqual(appointmentEmail('arrived', d), null); // in-app only
});

test('details and the app link are in the email; guardians see the patient name', () => {
  const mail = appointmentEmail('confirmed', { ...d, patientName: 'Mia Reyes' });
  assert.match(mail.text, /Patient: Mia Reyes/);
  assert.match(mail.text, /Dentist: Dr. Palacios/);
  assert.match(mail.html, /https:\/\/clinic\.example\/dashboard/);
  assert.doesNotMatch(appointmentEmail('confirmed', d).text, /Patient:/);
});

test('values are HTML-escaped (no injected markup)', () => {
  const mail = appointmentEmail('cancelled', { ...d, reason: '<script>alert(1)</script>' });
  assert.doesNotMatch(mail.html, /<script>/);
  assert.match(mail.html, /&lt;script&gt;/);
});

test('reminder goes out 2 to 24 hours before an active appointment, once', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const at = (h) => new Date(now.getTime() + h * 3600000);
  assert.strictEqual(isReminderDue({ status: 'confirmed', startAt: at(20), reminderSentAt: null, now }), true);
  assert.strictEqual(isReminderDue({ status: 'confirmed', startAt: at(30), reminderSentAt: null, now }), false); // too early
  assert.strictEqual(isReminderDue({ status: 'confirmed', startAt: at(1), reminderSentAt: null, now }), false); // too close
  assert.strictEqual(isReminderDue({ status: 'pending', startAt: at(20), reminderSentAt: null, now }), false);
  assert.strictEqual(isReminderDue({ status: 'confirmed', startAt: at(20), reminderSentAt: now, now }), false); // already sent
});

test('demo / reserved test addresses are never really emailed', () => {
  const { isTestAddress } = require('../services/emailService');
  assert.strictEqual(isTestAddress('patient@saveandsmile.test'), true);
  assert.strictEqual(isTestAddress('someone@clinic.example'), true);
  assert.strictEqual(isTestAddress('juan@gmail.com'), false);
});
