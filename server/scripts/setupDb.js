// Creates (or resets) the database structure and loads starting data.
//
//   npm run db:setup   -> create tables if missing + clinic defaults (hours, services)
//   npm run db:demo    -> same, plus demo accounts and sample appointments
//   npm run db:reset   -> DROP EVERYTHING in the database, then db:setup + demo (development only!)
//
// Tables come from the Sequelize models (sequelize.sync). sync() creates MISSING tables but never
// changes existing ones, so new columns on existing tables are added by upgradeColumns() below
// (safe to run again; it never deletes data).
//
// Logins live in Supabase Auth. Demo accounts get a Supabase login too, which needs
// SUPABASE_URL and SUPABASE_SECRET_KEY in .env (without them the demo people exist but cannot sign in).
const config = require('../config');
const { createConfirmedLogin, adminConfigured } = require('../services/supabaseAuth');
const {
  sequelize, User, DoctorProfile, DoctorSchedule, PatientRecord, Guardianship, Service, ClinicSchedule, Appointment,
} = require('../models');
const { manilaDate, addDays, toInstant, dayOfWeek } = require('../utils/time');

const args = process.argv.slice(2);
const RESET = args.includes('--reset');
const DEMO = args.includes('--demo');

const DEFAULT_SERVICES = [
  { name: 'Dental Consultation', description: 'Check-up and consultation with the dentist.', durationMinutes: 30, price: 500 },
  { name: 'Oral Prophylaxis (Cleaning)', description: 'Professional teeth cleaning and polishing.', durationMinutes: 60, price: 1000 },
  { name: 'Tooth Filling (Pasta)', description: 'Restoration of a cavity with filling material.', durationMinutes: 60, price: 1200 },
  { name: 'Tooth Extraction', description: 'Removal of a tooth.', durationMinutes: 60, price: 1000 },
  { name: 'Braces Adjustment', description: 'Regular adjustment visit for orthodontic braces.', durationMinutes: 30, price: 1500 },
  { name: 'Teeth Whitening', description: 'Cosmetic teeth whitening treatment.', durationMinutes: 90, price: 8000 },
];

const ACTIVE = "('pending','confirmed','rescheduled','arrived','in_progress')";

async function addNoOverlapConstraint() {
  // Old single-chair constraint from version 1 (only exists on databases that were not reset).
  await sequelize.query('ALTER TABLE "Appointments" DROP CONSTRAINT IF EXISTS appointments_no_overlap');

  const [rows] = await sequelize.query("SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_overlap_per_doctor'");
  if (rows.length > 0) return console.log('  - per-doctor overlap protection already installed');
  try {
    // btree_gist lets one GiST index combine "same doctor" (=) with "time ranges overlap" (&&).
    // Supabase keeps extensions in the "extensions" schema; plain PostgreSQL uses the default schema.
    try {
      await sequelize.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions');
    } catch (e) {
      await sequelize.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
    }
    // PostgreSQL itself refuses two active appointments of the SAME doctor whose times overlap.
    await sequelize.query(`
      ALTER TABLE "Appointments"
      ADD CONSTRAINT appointments_no_overlap_per_doctor
      EXCLUDE USING gist ("doctorId" WITH =, tstzrange("startAt", "endAt", '[)') WITH &&)
      WHERE (status IN ${ACTIVE})
    `);
    console.log('  - per-doctor overlap protection installed (database-level double-booking guard)');
  } catch (err) {
    console.warn('  ! Could not install the database overlap constraint:', err.message);
    console.warn('  ! The app still blocks double booking with a transaction + lock, but please tell your team.');
  }
}

// Supabase publishes every table in the "public" schema through its REST API, reachable with the
// public anon key. Row Level Security with no policies closes that door completely. This Express
// server connects as the table owner, which RLS does not restrict, so the app keeps working.
async function enableRowLevelSecurity() {
  const tables = await sequelize.getQueryInterface().showAllTables();
  for (const table of tables) {
    await sequelize.query(`ALTER TABLE "${String(table).replace(/"/g, '""')}" ENABLE ROW LEVEL SECURITY`);
  }
  console.log(`  - row level security enabled on ${tables.length} tables (blocks Supabase public API access)`);
}

// Columns added after the first version. Each runs only if the column is missing.
const UPGRADES = [
  { table: 'Users', column: 'authUserId', sql: 'ALTER TABLE "Users" ADD COLUMN "authUserId" UUID UNIQUE' },
  { table: 'Appointments', column: 'reminderSentAt', sql: 'ALTER TABLE "Appointments" ADD COLUMN "reminderSentAt" TIMESTAMP WITH TIME ZONE' },
  // Appointment policy (December 2026): booking source, emergencies, no-shows and strikes
  { table: 'Appointments', column: 'source', sql: `ALTER TABLE "Appointments" ADD COLUMN "source" VARCHAR(10) NOT NULL DEFAULT 'online'` },
  { table: 'Appointments', column: 'isEmergency', sql: 'ALTER TABLE "Appointments" ADD COLUMN "isEmergency" BOOLEAN NOT NULL DEFAULT false' },
  { table: 'Appointments', column: 'noShowAt', sql: 'ALTER TABLE "Appointments" ADD COLUMN "noShowAt" TIMESTAMP WITH TIME ZONE' },
  { table: 'Appointments', column: 'noShowBy', sql: 'ALTER TABLE "Appointments" ADD COLUMN "noShowBy" VARCHAR(10)' },
  { table: 'Appointments', column: 'strikeWaived', sql: 'ALTER TABLE "Appointments" ADD COLUMN "strikeWaived" BOOLEAN NOT NULL DEFAULT false' },
  { table: 'Appointments', column: 'strikeWaivedReason', sql: 'ALTER TABLE "Appointments" ADD COLUMN "strikeWaivedReason" VARCHAR(255)' },
  { table: 'Payments', column: 'reasonCategory', sql: 'ALTER TABLE "Payments" ADD COLUMN "reasonCategory" VARCHAR(20)' },
  { table: 'PatientRecords', column: 'onlineBookingOverride', sql: 'ALTER TABLE "PatientRecords" ADD COLUMN "onlineBookingOverride" BOOLEAN NOT NULL DEFAULT false' },
  // Family (December 2026): adults who need someone to book for them
  { table: 'PatientRecords', column: 'careNeed', sql: 'ALTER TABLE "PatientRecords" ADD COLUMN "careNeed" VARCHAR(20)' },
  // Identity verification and imports of old records (December 2026)
  {
    table: 'PatientRecords', column: 'identityVerifiedAt',
    sql: 'ALTER TABLE "PatientRecords" ADD COLUMN "identityVerifiedAt" TIMESTAMP WITH TIME ZONE',
    // Patients the clinic has already seen (a completed visit) are not "pending verification".
    then: [`UPDATE "PatientRecords" p SET "identityVerifiedAt" = NOW()
      WHERE EXISTS (SELECT 1 FROM "Appointments" a WHERE a."patientRecordId" = p.id AND a.status = 'completed')`],
  },
  { table: 'PatientRecords', column: 'identityVerifiedById', sql: 'ALTER TABLE "PatientRecords" ADD COLUMN "identityVerifiedById" INTEGER' },
  { table: 'PatientRecords', column: 'legacyNo', sql: 'ALTER TABLE "PatientRecords" ADD COLUMN "legacyNo" VARCHAR(40)' },
  { table: 'PatientRecords', column: 'importedAt', sql: 'ALTER TABLE "PatientRecords" ADD COLUMN "importedAt" TIMESTAMP WITH TIME ZONE' },
];

// Runs BEFORE sync() too: sync() also adds missing indexes to existing tables, and an index on a new
// column fails if the column is not there yet. A table that does not exist yet is skipped (sync creates it whole).
async function describeIfExists(qi, table) {
  try { return await qi.describeTable(table); } catch (e) { return null; }
}

async function upgradeColumns() {
  const qi = sequelize.getQueryInterface();
  for (const u of UPGRADES) {
    const columns = await describeIfExists(qi, u.table);
    if (columns && !columns[u.column]) {
      await sequelize.query(u.sql);
      for (const sql of u.then || []) await sequelize.query(sql); // one-time fill-in for existing rows
      console.log(`  - added column ${u.table}.${u.column}`);
    }
  }
  // Passwords moved to Supabase Auth: the old password column must allow empty values.
  const users = await describeIfExists(qi, 'Users');
  if (users && users.passwordHash && users.passwordHash.allowNull === false) {
    await sequelize.query('ALTER TABLE "Users" ALTER COLUMN "passwordHash" DROP NOT NULL');
    console.log('  - Users.passwordHash is now optional (logins are in Supabase Auth)');
  }
}

// Version 2 days off (DoctorTimeOff) become approved whole-day leave, once.
async function migrateDaysOff() {
  const { DoctorTimeOff, DoctorLeave } = require('../models');
  if ((await DoctorLeave.count()) > 0) return;
  const old = await DoctorTimeOff.findAll();
  for (const t of old) {
    await DoctorLeave.create({
      doctorId: t.doctorId, startDate: t.date, endDate: t.date, allDay: true, leaveType: 'personal', reason: t.reason,
      status: 'approved', requestedById: t.doctorId, reviewedById: t.doctorId, reviewedAt: new Date(),
    });
  }
  if (old.length) console.log(`  - ${old.length} old day(s) off copied to approved leave`);
}

async function seedDefaults() {
  if ((await ClinicSchedule.count()) === 0) {
    // Based on the clinic's printed form: "Open daily 9am to 8pm". Change in Clinic Settings.
    const days = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: null, breakEnd: null,
    }));
    await ClinicSchedule.bulkCreate(days);
    console.log('  - default clinic hours added (daily 09:00-20:00)');
  }
  if ((await Service.count()) === 0) {
    await Service.bulkCreate(DEFAULT_SERVICES);
    console.log('  - sample services added (durations and prices are placeholders to confirm with the clinic)');
  }
}

// A demo account: the clinic row plus a confirmed Supabase login with the demo password.
async function ensureAccount({ name, email, password, role, phone }) {
  let user = await User.findOne({ where: { email } });
  if (!user) user = await User.create({ name, email, role, phone });
  if (!user.authUserId && adminConfigured()) {
    const authUserId = await createConfirmedLogin({ email, password, name, reuseExisting: true });
    await user.update({ authUserId });
    console.log(`  - Supabase login ready for ${email}`);
  }
  return user;
}

async function ensureDoctor({ name, email, displayName, isLeadDoctor, licenseNo, week }) {
  const user = await ensureAccount({ name, email, password: 'Doctor12345', role: 'doctor', phone: null });
  if (!(await DoctorProfile.findOne({ where: { userId: user.id } }))) {
    await DoctorProfile.create({ userId: user.id, displayName, isLeadDoctor, licenseNo });
  }
  if ((await DoctorSchedule.count({ where: { doctorId: user.id } })) === 0) {
    await DoctorSchedule.bulkCreate(week.map((d) => ({ ...d, doctorId: user.id })));
  }
  return user;
}

async function ensurePatientAccount({ name, email, password, phone, record }) {
  const user = await ensureAccount({ name, email, password, role: 'patient', phone });
  let own = await PatientRecord.findOne({ where: { userId: user.id } });
  if (!own) {
    own = await PatientRecord.create({
      userId: user.id, fullName: name, phone, email, privacyConsent: true, privacyConsentAt: new Date(), ...record,
    });
  }
  return { user, record: own };
}

const week = (fn) => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, ...fn(d) }));

async function seedDemo() {
  // Fictional demo people. The lead doctor's display name follows the clinic owner's title only.
  const lead = await ensureDoctor({
    name: 'Lead Doctor Demo', email: 'doctor@saveandsmile.test', displayName: 'Dr. Palacios (demo)', isLeadDoctor: true, licenseNo: 'DEMO-0001',
    // Monday to Saturday 9:00-17:00, lunch 12:00-13:00; Sunday off
    week: week((d) => ({ isOpen: d !== 0, openTime: '09:00', closeTime: '17:00', breakStart: '12:00', breakEnd: '13:00' })),
  });
  const associate = await ensureDoctor({
    name: 'Associate Doctor Demo', email: 'associate@saveandsmile.test', displayName: 'Dr. Santos (demo)', isLeadDoctor: false, licenseNo: 'DEMO-0002',
    // Every day 13:00-20:00
    week: week(() => ({ isOpen: true, openTime: '13:00', closeTime: '20:00', breakStart: null, breakEnd: null })),
  });
  const staff = await ensureAccount({ name: 'Demo Front Desk', email: 'staff@saveandsmile.test', password: 'Staff12345', role: 'staff', phone: '09170000002' });
  await ensureAccount({ name: 'Demo Assistant', email: 'staff2@saveandsmile.test', password: 'Staff12345', role: 'staff', phone: '09170000005' });

  const { record: juan } = await ensurePatientAccount({
    name: 'Juan Dela Cruz', email: 'patient@saveandsmile.test', password: 'Patient12345', phone: '09170000003',
    // A complete patient information form (required before booking online)
    record: {
      birthDate: '1990-04-12', sex: 'male', address: 'Sample Street, Talisay City', allergyDrug: 'Penicillin', medicalHistory: ['allergy', 'hypertension'],
      emergencyContactName: 'Rosa Dela Cruz', emergencyContactPhone: '09170000013', medications: 'Losartan 50 mg',
    },
  });

  // A parent with an account and her 8-year-old daughter (a minor: no login of her own).
  // The guardian link is not verified yet: staff verify it at the first visit.
  const { user: ana } = await ensurePatientAccount({
    name: 'Ana Reyes', email: 'guardian@saveandsmile.test', password: 'Guardian12345', phone: '09170000006',
    record: {
      birthDate: '1988-07-21', sex: 'female', address: 'Sample Street, Talisay City', medicalHistory: ['none'],
      allergyDrug: 'None', medications: 'None', emergencyContactName: 'Ramon Reyes', emergencyContactPhone: '09170000016',
    },
  });
  let mia = await PatientRecord.findOne({ where: { fullName: 'Mia Reyes' } });
  if (!mia) {
    const eightYearsAgo = `${Number(manilaDate(new Date()).slice(0, 4)) - 8}-03-15`;
    mia = await PatientRecord.create({
      fullName: 'Mia Reyes', birthDate: eightYearsAgo, sex: 'female', phone: ana.phone,
      guardianName: ana.name, guardianRelationship: 'mother', guardianPhone: ana.phone,
      allergyFood: 'Peanuts', medicalHistory: ['allergy'], allergyDrug: 'None', medications: 'None',
      address: 'Sample Street, Talisay City', emergencyContactName: ana.name, emergencyContactPhone: ana.phone, privacyConsent: true, privacyConsentAt: new Date(), createdById: ana.id,
    });
    await Guardianship.create({ accountUserId: ana.id, patientRecordId: mia.id, relationship: 'mother', isPrimary: true });
  }

  // A walk-in patient registered by staff (no online account)
  let maria = await PatientRecord.findOne({ where: { fullName: 'Maria Santos', userId: null } });
  if (!maria) {
    maria = await PatientRecord.create({
      fullName: 'Maria Santos', phone: '09170000004', birthDate: '1985-09-30', sex: 'female',
      address: 'Sample Street, Cebu City', occupation: 'Teacher', createdById: staff.id,
    });
  }

  if ((await Appointment.count()) === 0) {
    const services = await Service.findAll({ order: [['id', 'ASC']] });
    const today = manilaDate(new Date());
    // The next date (from `from`) on which the lead doctor works (not Sunday).
    const workday = (from) => (dayOfWeek(from) === 0 ? addDays(from, 1) : from);
    const make = (record, doctor, service, date, time, status, extra = {}) => {
      const startAt = toInstant(date, time);
      return {
        patientRecordId: record.id, doctorId: doctor.id, serviceId: service.id, bookedById: staff.id,
        startAt, endAt: new Date(startAt.getTime() + service.durationMinutes * 60000),
        status, notes: 'Sample appointment (demo data)', ...extra,
      };
    };
    await Appointment.bulkCreate([
      make(juan, lead, services[1], workday(addDays(today, -7)), '10:00', 'completed', { completedAt: new Date() }),
      make(juan, lead, services[0], workday(addDays(today, 2)), '10:00', 'confirmed'),
      make(juan, associate, services[2], addDays(today, 3), '14:00', 'pending'),
      make(maria, associate, services[0], addDays(today, 3), '15:00', 'confirmed'),
      make(maria, associate, services[4], today, '18:00', 'confirmed'),
      make(mia, lead, services[0], workday(addDays(today, 4)), '09:30', 'confirmed', { bookedById: ana.id, guardianAgreementAt: new Date() }),
    ]);
    console.log('  - sample appointments added');
  }
  console.log('  - demo accounts ready (see README for logins). Do NOT keep them on a real server.');
}

async function main() {
  if (!config.db.name || !config.db.user || !config.db.password) {
    console.error('Set DB_NAME, DB_USER and DB_PASSWORD in the .env file first (copy .env.example).');
    process.exit(1);
  }
  if (RESET && config.nodeEnv === 'production') {
    console.error('Refusing to reset the database while NODE_ENV=production.');
    process.exit(1);
  }

  await sequelize.authenticate();
  console.log(`Connected to PostgreSQL database "${config.db.name}".`);

  if (RESET) {
    console.log('RESET: dropping all existing tables...');
    const qi = sequelize.getQueryInterface();
    await qi.dropAllTables();
    await qi.dropAllEnums();
  }

  await upgradeColumns(); // new columns on existing tables first (see upgradeColumns)
  await sequelize.sync(); // creates any missing tables and indexes; never touches existing data
  await upgradeColumns(); // again, for anything that depends on a table sync just created
  await migrateDaysOff();
  console.log('Tables are ready.');
  await addNoOverlapConstraint();
  await enableRowLevelSecurity();
  await seedDefaults();
  if (DEMO) {
    if (!adminConfigured()) console.warn('  ! SUPABASE_SECRET_KEY is not set: demo accounts get no Supabase login (they cannot sign in).');
    await seedDemo();
  }

  console.log('Done.');
  await sequelize.close();
}

main().catch(async (err) => {
  console.error('Database setup failed:', err.message);
  try { await sequelize.close(); } catch (e) { /* ignore */ }
  process.exit(1);
});
