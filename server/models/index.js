// Loads every model and defines how they relate to each other.
const sequelize = require('../config/database');
const User = require('./User');
const DoctorProfile = require('./DoctorProfile');
const DoctorSchedule = require('./DoctorSchedule');
const DoctorTimeOff = require('./DoctorTimeOff');
const PatientRecord = require('./PatientRecord');
const Guardianship = require('./Guardianship');
const Service = require('./Service');
const ClinicSchedule = require('./ClinicSchedule');
const BlockedDate = require('./BlockedDate');
const Setting = require('./Setting');
const Appointment = require('./Appointment');
const Notification = require('./Notification');
const AuditLog = require('./AuditLog');
const Payment = require('./Payment');
const WebhookEvent = require('./WebhookEvent');
const ContactLog = require('./ContactLog');
const DoctorLeave = require('./DoctorLeave');
const WaitlistEntry = require('./WaitlistEntry');
const FamilyInvite = require('./FamilyInvite');

// Doctors
User.hasOne(DoctorProfile, { foreignKey: 'userId', as: 'doctorProfile', onDelete: 'CASCADE' });
DoctorProfile.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(DoctorSchedule, { foreignKey: 'doctorId', as: 'doctorSchedules', onDelete: 'CASCADE' });
DoctorSchedule.belongsTo(User, { foreignKey: 'doctorId', as: 'doctor' });
User.hasMany(DoctorTimeOff, { foreignKey: 'doctorId', as: 'timeOff', onDelete: 'CASCADE' });
DoctorTimeOff.belongsTo(User, { foreignKey: 'doctorId', as: 'doctor' });

// Patients: an adult's own record, and records managed through guardianships
User.hasOne(PatientRecord, { foreignKey: 'userId', as: 'ownRecord', onDelete: 'SET NULL' });
PatientRecord.belongsTo(User, { foreignKey: 'userId', as: 'account' });
User.hasMany(Guardianship, { foreignKey: 'accountUserId', as: 'guardianships', onDelete: 'CASCADE' });
Guardianship.belongsTo(User, { foreignKey: 'accountUserId', as: 'account' });
PatientRecord.hasMany(Guardianship, { foreignKey: 'patientRecordId', as: 'guardianships', onDelete: 'CASCADE' });
Guardianship.belongsTo(PatientRecord, { foreignKey: 'patientRecordId', as: 'patientRecord' });
Guardianship.belongsTo(User, { foreignKey: 'verifiedById', as: 'verifiedBy' });

// Appointments
PatientRecord.hasMany(Appointment, { foreignKey: 'patientRecordId', as: 'appointments' });
Appointment.belongsTo(PatientRecord, { foreignKey: 'patientRecordId', as: 'patient' });
User.hasMany(Appointment, { foreignKey: 'doctorId', as: 'doctorAppointments' });
Appointment.belongsTo(User, { foreignKey: 'doctorId', as: 'doctor' });
Appointment.belongsTo(User, { foreignKey: 'bookedById', as: 'bookedBy' });
Service.hasMany(Appointment, { foreignKey: 'serviceId', as: 'appointments' });
Appointment.belongsTo(Service, { foreignKey: 'serviceId', as: 'service' });

// Notifications go to login accounts
User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications', onDelete: 'CASCADE' });
Notification.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Appointment.hasMany(Notification, { foreignKey: 'appointmentId', as: 'notifications', onDelete: 'SET NULL' });
Notification.belongsTo(Appointment, { foreignKey: 'appointmentId', as: 'appointment' });

AuditLog.belongsTo(User, { foreignKey: 'actorId', as: 'actor' });

// Booking-fee payments (history is kept: an appointment can have several attempts)
Appointment.hasMany(Payment, { foreignKey: 'appointmentId', as: 'payments', onDelete: 'CASCADE' });
Payment.belongsTo(Appointment, { foreignKey: 'appointmentId', as: 'appointment' });
Payment.belongsTo(User, { foreignKey: 'recordedById', as: 'recordedBy' });

// Doctors' leave requests (approved by the lead doctor)
User.hasMany(DoctorLeave, { foreignKey: 'doctorId', as: 'leaves', onDelete: 'CASCADE' });
DoctorLeave.belongsTo(User, { foreignKey: 'doctorId', as: 'doctor' });
DoctorLeave.belongsTo(User, { foreignKey: 'reviewedById', as: 'reviewedBy' });

// Front-desk call log and today's walk-in wait list
Appointment.hasMany(ContactLog, { foreignKey: 'appointmentId', as: 'contactLogs', onDelete: 'CASCADE' });
ContactLog.belongsTo(Appointment, { foreignKey: 'appointmentId', as: 'appointment' });
ContactLog.belongsTo(User, { foreignKey: 'staffId', as: 'staff' });
WaitlistEntry.belongsTo(PatientRecord, { foreignKey: 'patientRecordId', as: 'patient' });
WaitlistEntry.belongsTo(Service, { foreignKey: 'serviceId', as: 'service' });
WaitlistEntry.belongsTo(User, { foreignKey: 'doctorId', as: 'doctor' });

// Invite codes that let a second relative book for the same family member
PatientRecord.hasMany(FamilyInvite, { foreignKey: 'patientRecordId', as: 'invites', onDelete: 'CASCADE' });
FamilyInvite.belongsTo(PatientRecord, { foreignKey: 'patientRecordId', as: 'patientRecord' });
FamilyInvite.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy' });

module.exports = {
  sequelize, User, DoctorProfile, DoctorSchedule, DoctorTimeOff, PatientRecord, Guardianship, Service,
  ClinicSchedule, BlockedDate, Setting, Appointment, Notification, AuditLog, Payment, WebhookEvent,
  ContactLog, WaitlistEntry, DoctorLeave, FamilyInvite,
};
