const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// A doctor's request to be away (like an employee leave form). Only APPROVED leave removes the
// doctor's times from booking. Whole days can span several dates (startDate..endDate); part of a
// day (half day, a few hours) is one date with startTime..endTime.
//   status: pending (waiting for the lead doctor) -> approved | rejected; cancelled = withdrawn
const LEAVE_TYPES = ['vacation', 'sick', 'personal', 'emergency', 'training', 'other'];
const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

const DoctorLeave = sequelize.define(
  'DoctorLeave',
  {
    doctorId: { type: DataTypes.INTEGER, allowNull: false },
    startDate: { type: DataTypes.DATEONLY, allowNull: false },
    endDate: { type: DataTypes.DATEONLY, allowNull: false },
    allDay: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    startTime: { type: DataTypes.STRING(5), allowNull: true }, // "HH:MM", part-day leave only
    endTime: { type: DataTypes.STRING(5), allowNull: true },
    leaveType: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'personal', validate: { isIn: [LEAVE_TYPES] } },
    reason: { type: DataTypes.STRING(255), allowNull: true },
    status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'pending', validate: { isIn: [STATUSES] } },
    requestedById: { type: DataTypes.INTEGER, allowNull: false },
    reviewedById: { type: DataTypes.INTEGER, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    reviewNote: { type: DataTypes.STRING(255), allowNull: true },
  },
  { tableName: 'DoctorLeaves', indexes: [{ fields: ['doctorId', 'startDate'] }, { fields: ['status'] }] }
);

DoctorLeave.LEAVE_TYPES = LEAVE_TYPES;
DoctorLeave.STATUSES = STATUSES;
module.exports = DoctorLeave;
