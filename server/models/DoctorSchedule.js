const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// A doctor's own weekly hours (one row per doctor per weekday, 0 = Sunday ... 6 = Saturday).
// Bookable time is these hours limited to the clinic's opening hours (ClinicSchedules).
const DoctorSchedule = sequelize.define(
  'DoctorSchedule',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    doctorId: { type: DataTypes.INTEGER, allowNull: false }, // Users.id of the doctor
    dayOfWeek: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 0, max: 6 } },
    isOpen: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    openTime: { type: DataTypes.TIME, allowNull: false },
    closeTime: { type: DataTypes.TIME, allowNull: false },
    breakStart: { type: DataTypes.TIME, allowNull: true },
    breakEnd: { type: DataTypes.TIME, allowNull: true },
  },
  { tableName: 'DoctorSchedules', indexes: [{ unique: true, fields: ['doctorId', 'dayOfWeek'] }] }
);

module.exports = DoctorSchedule;
