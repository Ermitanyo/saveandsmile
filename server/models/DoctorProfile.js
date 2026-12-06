const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Extra details for accounts with role "doctor". Exactly one doctor is the lead doctor
// (the clinic owner): only the lead doctor manages accounts, services, the fee and clinic settings.
const DoctorProfile = sequelize.define(
  'DoctorProfile',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
    displayName: { type: DataTypes.STRING(120), allowNull: false },
    isLeadDoctor: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    licenseNo: { type: DataTypes.STRING(60), allowNull: true }, // PRC license, free text
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }, // false = not bookable
  },
  { tableName: 'DoctorProfiles' }
);

module.exports = DoctorProfile;
