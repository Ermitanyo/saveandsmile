const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// A one-time code that lets another relative book for a family member (for example the second
// parent of a child), without creating a second record for the same person. Only a hash of the code
// is stored. The new link starts "not yet verified", like any other (see services/guardianRules.js).
const FamilyInvite = sequelize.define(
  'FamilyInvite',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    patientRecordId: { type: DataTypes.INTEGER, allowNull: false },
    createdById: { type: DataTypes.INTEGER, allowNull: false },
    codeHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    // Made by the patient for their own record ("let someone book for me"): counts as their consent.
    selfInvite: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    usedAt: { type: DataTypes.DATE, allowNull: true },
    usedById: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'FamilyInvites', updatedAt: false, indexes: [{ fields: ['patientRecordId'] }] }
);

module.exports = FamilyInvite;
