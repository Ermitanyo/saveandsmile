const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Links a login account (the parent or legal guardian) to a patient record they manage.
// Starts unverified; staff or a doctor verifies after seeing an ID or birth certificate.
const Guardianship = sequelize.define(
  'Guardianship',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    accountUserId: { type: DataTypes.INTEGER, allowNull: false },
    patientRecordId: { type: DataTypes.INTEGER, allowNull: false },
    relationship: { type: DataTypes.STRING(60), allowNull: false }, // mother, father, legal guardian, ...
    isPrimary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    verifiedAt: { type: DataTypes.DATE, allowNull: true },
    verifiedById: { type: DataTypes.INTEGER, allowNull: true },
    active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    // When the dependent turns 18, booking through this link stops until the patient consents
    // (or staff re-enables it on request). This records that consent / re-enable moment.
    adultConsentAt: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'Guardianships', indexes: [{ unique: true, fields: ['accountUserId', 'patientRecordId'] }] }
);

module.exports = Guardianship;
