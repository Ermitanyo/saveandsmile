const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Today's walk-in wait list: patients who came in when their chosen doctor had no free time.
// When a slot frees up (cancellation, no-show), the front desk books them from here.
const STATUSES = ['waiting', 'booked', 'left'];

const WaitlistEntry = sequelize.define(
  'WaitlistEntry',
  {
    patientRecordId: { type: DataTypes.INTEGER, allowNull: false },
    serviceId: { type: DataTypes.INTEGER, allowNull: false },
    doctorId: { type: DataTypes.INTEGER, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },   // clinic day (Manila)
    isEmergency: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    note: { type: DataTypes.STRING(255), allowNull: true },
    status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'waiting', validate: { isIn: [STATUSES] } },
    addedById: { type: DataTypes.INTEGER, allowNull: false },
    appointmentId: { type: DataTypes.INTEGER, allowNull: true }, // set when booked
  },
  { tableName: 'WaitlistEntries', indexes: [{ fields: ['date', 'status'] }] }
);

WaitlistEntry.STATUSES = STATUSES;
module.exports = WaitlistEntry;
