const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// A whole day one doctor is away. Clinic-wide holidays are BlockedDates instead.
const DoctorTimeOff = sequelize.define(
  'DoctorTimeOff',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    doctorId: { type: DataTypes.INTEGER, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },
    reason: { type: DataTypes.STRING(255), allowNull: true },
  },
  { tableName: 'DoctorTimeOff', indexes: [{ unique: true, fields: ['doctorId', 'date'] }] }
);

module.exports = DoctorTimeOff;
