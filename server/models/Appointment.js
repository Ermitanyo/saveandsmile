const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// pending      = online request / unpaid hold
// confirmed    = fee paid (or booked by the clinic)
// rescheduled  = moved to a new time, still active
// arrived      = checked in at the front desk
// in_progress  = with the doctor
// completed, cancelled, no_show, expired (unpaid hold that timed out) = final
const STATUSES = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show', 'expired'];

const Appointment = sequelize.define(
  'Appointment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    patientRecordId: { type: DataTypes.INTEGER, allowNull: false },
    doctorId: { type: DataTypes.INTEGER, allowNull: false },   // Users.id of the doctor
    serviceId: { type: DataTypes.INTEGER, allowNull: false },
    bookedById: { type: DataTypes.INTEGER, allowNull: true },  // account that made the booking
    // timestamptz columns: stored in UTC, shown in Asia/Manila by the app
    startAt: { type: DataTypes.DATE, allowNull: false },
    endAt: { type: DataTypes.DATE, allowNull: false },
    status: { type: DataTypes.ENUM(...STATUSES), allowNull: false, defaultValue: 'pending' },
    notes: { type: DataTypes.STRING(500), allowNull: true },        // reason for visit, from the booker
    staffNotes: { type: DataTypes.STRING(1000), allowNull: true },  // front-desk notes, hidden from patients
    cancelReason: { type: DataTypes.STRING(255), allowNull: true },
    cancelledBy: { type: DataTypes.ENUM('patient', 'clinic', 'system'), allowNull: true },
    cancelledById: { type: DataTypes.INTEGER, allowNull: true },
    cancelledAt: { type: DataTypes.DATE, allowNull: true },
    cancelledLate: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    // Agreements ticked on the booking review step
    termsAcceptedAt: { type: DataTypes.DATE, allowNull: true },
    termsVersion: { type: DataTypes.STRING(20), allowNull: true },
    guardianAgreementAt: { type: DataTypes.DATE, allowNull: true },
    // Front desk (minors must come with a parent or legal guardian)
    guardianPresent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    guardianPresentAt: { type: DataTypes.DATE, allowNull: true },
    guardianCheckedById: { type: DataTypes.INTEGER, allowNull: true },
    arrivedAt: { type: DataTypes.DATE, allowNull: true },
    startedAt: { type: DataTypes.DATE, allowNull: true },
    completedAt: { type: DataTypes.DATE, allowNull: true },
    // Patients may reschedule once themselves; staff can allow more.
    patientRescheduleCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    // Unpaid online holds expire at this moment (null = no hold).
    holdExpiresAt: { type: DataTypes.DATE, allowNull: true },
    // When the "your appointment is tomorrow" email was sent (so it is sent only once)
    reminderSentAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    tableName: 'Appointments',
    indexes: [{ fields: ['startAt'] }, { fields: ['patientRecordId'] }, { fields: ['doctorId', 'startAt'] }, { fields: ['status'] }],
    validate: {
      endAfterStart() {
        if (this.endAt <= this.startAt) throw new Error('endAt must be after startAt');
      },
    },
  }
);

Appointment.STATUSES = STATUSES;
module.exports = Appointment;
