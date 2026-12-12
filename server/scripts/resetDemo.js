// Clean demo data for a walkthrough or presentation.
//
//   npm run db:demo-reset -- --yes
//
// What it does:
//   1. Deletes EVERY account that is not a demo account (@saveandsmile.test), in this database and
//      in Supabase Auth, so those email addresses can be registered again.
//   2. Deletes all appointments, payments, notifications, call logs, wait list, leave and audit log
//      (ids start again from 1).
//   3. Keeps the demo accounts, their patient forms, the clinic settings, services and hours.
//   4. Adds a fresh set of sample appointments in every status, around today's date.
//
// It deletes real data, so it only runs with --yes. Run `npm run db:demo` first on an empty database.
const { createClient } = require('@supabase/supabase-js');
const config = require('../config');
const {
  sequelize, User, PatientRecord, Guardianship, Service, Appointment, Payment, Notification,
  ContactLog, WaitlistEntry, DoctorLeave, FamilyInvite,
} = require('../models');
const { manilaDate, manilaTime, addDays, toInstant, dayOfWeek } = require('../utils/time');

const DEMO_DOMAIN = '@saveandsmile.test';
const FEE = 200;

if (!process.argv.includes('--yes')) {
  console.error('This deletes all non-demo accounts and all appointments. Run again with --yes to continue.');
  process.exit(1);
}

const isDemoEmail = (email) => String(email || '').toLowerCase().endsWith(DEMO_DOMAIN);

// ---------- 1. Supabase Auth logins that are not demo accounts ----------
async function deleteAuthLogins() {
  if (!config.supabase.url || !config.supabase.secretKey) {
    console.warn('  ! SUPABASE_SECRET_KEY not set: Supabase logins were NOT deleted.');
    return;
  }
  const admin = createClient(config.supabase.url, config.supabase.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  }).auth.admin;
  const all = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Could not list Supabase logins: ${error.message}`);
    all.push(...data.users);
    if (data.users.length < 200) break;
  }
  let removed = 0;
  for (const u of all) {
    if (isDemoEmail(u.email)) continue;
    const { error } = await admin.deleteUser(u.id);
    if (error) console.warn(`  ! Could not delete the login ${u.email}: ${error.message}`);
    else removed += 1;
  }
  console.log(`  - Supabase logins deleted: ${removed} (kept ${all.length - removed} demo logins)`);
}

// ---------- 2. Database clean-up ----------
async function cleanDatabase() {
  await sequelize.transaction(async (transaction) => {
    // Activity tables: emptied completely, ids restart from 1.
    await sequelize.query(
      'TRUNCATE "Notifications", "ContactLogs", "Payments", "WaitlistEntries", "Appointments", '
      + '"AuditLogs", "WebhookEvents", "DoctorLeaves" RESTART IDENTITY',
      { transaction },
    );

    const users = await User.findAll({ transaction });
    const keepIds = users.filter((u) => isDemoEmail(u.email)).map((u) => u.id);
    const dropIds = users.filter((u) => !isDemoEmail(u.email)).map((u) => u.id);

    // Patient records: keep the demo patients' own forms, Mia (Ana's daughter) and Maria (walk-in).
    const records = await PatientRecord.findAll({ transaction });
    const keepRecord = (r) => (r.userId && keepIds.includes(r.userId))
      || (!r.userId && ['Mia Reyes', 'Maria Santos'].includes(r.fullName) && keepIds.includes(r.createdById));
    const dropRecordIds = records.filter((r) => !keepRecord(r)).map((r) => r.id);

    // Family invite codes: none survive a reset (open codes would point at deleted people).
    await FamilyInvite.destroy({ where: {}, transaction });
    await Guardianship.destroy({ where: { patientRecordId: dropRecordIds }, transaction });
    await Guardianship.destroy({ where: { accountUserId: dropIds }, transaction });
    await PatientRecord.destroy({ where: { id: dropRecordIds }, transaction });
    await User.destroy({ where: { id: dropIds }, transaction });

    // Fresh start for the kept people: no booking override, guardian link not verified yet.
    await PatientRecord.update({ onlineBookingOverride: false, identityVerifiedAt: null, identityVerifiedById: null }, { where: {}, transaction });
    await Guardianship.update({ verifiedAt: null, verifiedById: null }, { where: {}, transaction });

    console.log(`  - accounts deleted: ${dropIds.length}, patient records deleted: ${dropRecordIds.length}`);
    console.log('  - appointments, payments, notifications, wait list, leave and audit log emptied');
  });
}

// ---------- 3. Sample data ----------
const HHMM = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

async function walkInPatient(fullName, extra, staff) {
  const [rec] = await PatientRecord.findOrCreate({
    where: { fullName, userId: null },
    defaults: { fullName, createdById: staff.id, address: 'Sample Street, Talisay City', ...extra },
  });
  return rec;
}

async function seedSamples() {
  const byEmail = async (email) => {
    const u = await User.findOne({ where: { email } });
    if (!u) throw new Error(`Demo account ${email} is missing. Run "npm run db:demo" first.`);
    return u;
  };
  const lead = await byEmail('doctor@saveandsmile.test');
  const assoc = await byEmail('associate@saveandsmile.test');
  const staff = await byEmail('staff@saveandsmile.test');
  const juanUser = await byEmail('patient@saveandsmile.test');
  const anaUser = await byEmail('guardian@saveandsmile.test');

  const juan = await PatientRecord.findOne({ where: { userId: juanUser.id } });
  const ana = await PatientRecord.findOne({ where: { userId: anaUser.id } });
  const mia = await PatientRecord.findOne({ where: { fullName: 'Mia Reyes' } });
  const maria = await PatientRecord.findOne({ where: { fullName: 'Maria Santos', userId: null } });
  // Extra walk-in / phone patients (fictional) so the calendar looks like a normal clinic day.
  const pedro = await walkInPatient('Pedro Garcia', { phone: '09170000021', birthDate: '1979-11-02', sex: 'male' }, staff);
  const liza = await walkInPatient('Liza Mendoza', { phone: '09170000022', birthDate: '1996-05-18', sex: 'female' }, staff);
  const carlo = await walkInPatient('Carlo Bautista', { phone: '09170000023', birthDate: '2001-01-27', sex: 'male' }, staff);
  const grace = await walkInPatient('Grace Lim', { phone: '09170000024', birthDate: '1983-08-09', sex: 'female' }, staff);

  // ID check: people the front desk has already seen are verified. Ana and her daughter Mia signed up
  // online and have not visited yet, so they stay "Pending verification" (demo: check Ana in today).
  await PatientRecord.update({ identityVerifiedAt: new Date(), identityVerifiedById: staff.id },
    { where: { id: [juan.id, maria.id, pedro.id, liza.id, carlo.id, grace.id] } });

  const svc = {};
  for (const s of await Service.findAll()) svc[s.name] = s;
  const S = {
    consult: svc['Dental Consultation'], cleaning: svc['Oral Prophylaxis (Cleaning)'], filling: svc['Tooth Filling (Pasta)'],
    extraction: svc['Tooth Extraction'], braces: svc['Braces Adjustment'], whitening: svc['Teeth Whitening'],
  };
  if (Object.values(S).some((s) => !s)) throw new Error('A default service is missing (renamed?). Check the Services page.');

  const today = manilaDate(new Date());
  const notSunday = (d) => (dayOfWeek(d) === 0 ? addDays(d, 1) : d);
  const at = (date, time) => toInstant(date, time);
  const now = new Date();
  const ago = (min) => new Date(now.getTime() - min * 60000);

  const book = async (o) => {
    const startAt = at(o.date, o.time);
    const appt = await Appointment.create({
      patientRecordId: o.patient.id, doctorId: o.doctor.id, serviceId: o.service.id,
      bookedById: o.bookedBy ? o.bookedBy.id : staff.id, source: o.source || 'online',
      startAt, endAt: new Date(startAt.getTime() + o.service.durationMinutes * 60000),
      status: o.status, notes: o.notes || null, staffNotes: o.staffNotes || null,
      termsAcceptedAt: o.source === 'online' || !o.source ? ago(60 * 24 * 3) : null,
      ...o.extra,
    });
    if (o.payment) {
      await Payment.create({
        appointmentId: appt.id, amount: FEE, currency: 'PHP', ...o.payment,
        recordedById: o.payment.method === 'online' ? null : staff.id,
      });
    }
    return appt;
  };

  // ---- Past visits ----
  const d7 = notSunday(addDays(today, -7));
  await book({ patient: juan, doctor: lead, service: S.cleaning, date: d7, time: '10:00', status: 'completed', bookedBy: juanUser,
    notes: 'Regular cleaning', extra: { arrivedAt: at(d7, '09:52'), startedAt: at(d7, '10:02'), completedAt: at(d7, '10:58') },
    payment: { method: 'online', status: 'paid', paidAt: at(addDays(d7, -2), '08:15'), providerPaymentId: 'demo-paid-1' } });

  const d5 = addDays(today, -5);
  await book({ patient: maria, doctor: assoc, service: S.consult, date: d5, time: '14:00', status: 'completed', source: 'walk_in',
    extra: { arrivedAt: at(d5, '13:55'), startedAt: at(d5, '14:00'), completedAt: at(d5, '14:25') },
    payment: { method: 'cash', status: 'paid', paidAt: at(d5, '13:56'), reference: 'OR-0001' } });

  const d3 = notSunday(addDays(today, -3));
  const noShow = await book({ patient: pedro, doctor: lead, service: S.extraction, date: d3, time: '11:00', status: 'no_show', source: 'phone',
    staffNotes: 'Called twice, no answer.', extra: { noShowAt: at(d3, '11:20'), noShowBy: 'staff' } });
  await ContactLog.create({ appointmentId: noShow.id, staffId: staff.id, outcome: 'no_answer', note: 'Rang at 11:15, no answer.' });

  const d2 = addDays(today, -2);
  await book({ patient: liza, doctor: assoc, service: S.filling, date: d2, time: '15:00', status: 'cancelled', source: 'phone',
    extra: { cancelReason: 'Out of town', cancelledBy: 'patient', cancelledAt: at(addDays(d2, -2), '10:00') } });

  const d1 = addDays(today, -1);
  await book({ patient: carlo, doctor: assoc, service: S.consult, date: d1, time: '16:00', status: 'expired',
    notes: 'Online booking: the deposit was not paid in time', bookedBy: staff,
    payment: { method: 'online', status: 'expired' } });

  // ---- Today: a busy clinic day around the current time ----
  const [hh, mm] = manilaTime(now).split(':').map(Number);
  const nowManila = hh * 60 + mm;
  // Current half hour, kept between 10:00 and 17:00 so every visit fits inside clinic hours (09:00-20:00).
  const slot = Math.min(17 * 60, Math.max(10 * 60, Math.floor(nowManila / 30) * 30));
  const todayDoc = slot - 30 >= 13 * 60 ? assoc : lead; // afternoon: associate doctor, morning: lead doctor

  await book({ patient: juan, doctor: lead, service: S.consult, date: today, time: '09:00', status: 'completed', bookedBy: juanUser,
    extra: { arrivedAt: at(today, '08:55'), startedAt: at(today, '09:00'), completedAt: at(today, '09:25') },
    payment: { method: 'online', status: 'paid', paidAt: at(addDays(today, -1), '19:40'), providerPaymentId: 'demo-paid-2' } });
  await book({ patient: grace, doctor: todayDoc, service: S.cleaning, date: today, time: HHMM(slot - 30), status: 'in_progress', source: 'phone',
    extra: { arrivedAt: ago(40), startedAt: ago(25) } });
  await book({ patient: carlo, doctor: todayDoc, service: S.consult, date: today, time: HHMM(slot + 30), status: 'arrived', source: 'walk_in',
    notes: 'Toothache', extra: { arrivedAt: ago(10) } });
  await book({ patient: maria, doctor: todayDoc, service: S.braces, date: today, time: HHMM(slot + 60), status: 'confirmed', source: 'phone' });
  await book({ patient: liza, doctor: todayDoc, service: S.consult, date: today, time: HHMM(slot + 90), status: 'pending', source: 'walk_in',
    notes: 'Walk-in, waiting for the doctor to approve' });
  // Ana (online, ID not checked yet) has a paid visit later today: sign in as Ana, show her QR code,
  // scan it on Scan check-in (checks her in), then press "ID checked".
  const anaToday = await book({ patient: ana, doctor: todayDoc, service: S.consult, date: today, time: HHMM(slot + 120), status: 'confirmed', bookedBy: anaUser,
    notes: 'Sensitive tooth', payment: { method: 'online', status: 'paid', paidAt: ago(60 * 20), providerPaymentId: 'demo-paid-5' } });
  await WaitlistEntry.create({ patientRecordId: pedro.id, serviceId: S.consult.id, doctorId: todayDoc.id, date: today,
    note: 'Wants to be seen today if a slot opens', addedById: staff.id });

  // ---- Upcoming ----
  const up2 = notSunday(addDays(today, 2));
  const juanNext = await book({ patient: juan, doctor: lead, service: S.filling, date: up2, time: '10:00', status: 'confirmed', bookedBy: juanUser,
    notes: 'Filling on the lower left molar',
    payment: { method: 'online', status: 'paid', paidAt: ago(60 * 5), providerPaymentId: 'demo-paid-3' } });
  await book({ patient: ana, doctor: assoc, service: S.cleaning, date: addDays(today, 3), time: '14:00', status: 'confirmed', bookedBy: anaUser,
    payment: { method: 'gcash', status: 'paid', paidAt: ago(60 * 3), reference: 'GCASH-DEMO-01' } });
  const miaNext = await book({ patient: mia, doctor: lead, service: S.consult, date: notSunday(addDays(today, 4)), time: '09:30', status: 'confirmed',
    bookedBy: anaUser, notes: 'First check-up', extra: { guardianAgreementAt: ago(60 * 2) },
    payment: { method: 'online', status: 'paid', paidAt: ago(60 * 2), providerPaymentId: 'demo-paid-4' } });
  await book({ patient: pedro, doctor: assoc, service: S.extraction, date: addDays(today, 5), time: '13:00', status: 'rescheduled', source: 'phone',
    staffNotes: 'Moved from an earlier date at the patient\'s request' });
  await book({ patient: grace, doctor: lead, service: S.whitening, date: notSunday(addDays(today, 8)), time: '13:00', status: 'confirmed', source: 'phone' });

  // ---- Doctor leave: one approved, one waiting for the lead doctor ----
  const leaveDay = notSunday(addDays(today, 6));
  await DoctorLeave.create({ doctorId: lead.id, startDate: leaveDay, endDate: leaveDay, allDay: false, startTime: '13:00', endTime: '17:00',
    leaveType: 'training', reason: 'Dental seminar', status: 'approved', requestedById: lead.id, reviewedById: lead.id, reviewedAt: now });
  const vac = addDays(today, 10);
  await DoctorLeave.create({ doctorId: assoc.id, startDate: vac, endDate: addDays(vac, 1), allDay: true, leaveType: 'vacation',
    reason: 'Family trip', status: 'pending', requestedById: assoc.id });

  // ---- In-app notifications for the demo patients ----
  await Notification.bulkCreate([
    { userId: juanUser.id, appointmentId: juanNext.id, message: 'You have paid the deposit for your Tooth Filling (Pasta) appointment. Your appointment is confirmed. See you then!' },
    { userId: anaUser.id, appointmentId: anaToday.id, message: 'Your Dental Consultation appointment today is confirmed. Bring a valid ID: it is your first visit.' },
    { userId: anaUser.id, appointmentId: miaNext.id, message: 'Your Dental Consultation appointment for Mia Reyes is confirmed. Please bring your ID and her birth certificate.' },
  ]);

  console.log(`  - sample data added: ${await Appointment.count()} appointments, ${await Payment.count()} payments, 1 wait-list entry, 2 leave entries, 3 notifications`);
}

async function main() {
  await sequelize.authenticate();
  console.log(`Connected to "${config.db.name}".`);
  await deleteAuthLogins();
  await cleanDatabase();
  await seedSamples();
  console.log('Done. Demo logins: see README (passwords unchanged).');
  await sequelize.close();
}

main().catch(async (err) => {
  console.error('Demo reset failed:', err.message);
  try { await sequelize.close(); } catch (e) { /* ignore */ }
  process.exit(1);
});
