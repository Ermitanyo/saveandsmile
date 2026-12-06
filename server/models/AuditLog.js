const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Who did what, when. The summary is short and never contains medical details,
// passwords or tokens (for example "Edited medical history", not the history itself).
const AuditLog = sequelize.define(
  'AuditLog',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    actorId: { type: DataTypes.INTEGER, allowNull: true }, // null = the system (e.g. hold expiry, webhook)
    action: { type: DataTypes.STRING(60), allowNull: false },   // e.g. patient.update, payment.refund
    entity: { type: DataTypes.STRING(40), allowNull: false },   // e.g. PatientRecord, Payment
    entityId: { type: DataTypes.INTEGER, allowNull: true },
    summary: { type: DataTypes.STRING(500), allowNull: true },
    // Previous values kept for edits that must stay reviewable (clinical notes). Doctors only.
    before: { type: DataTypes.JSONB, allowNull: true },
  },
  { tableName: 'AuditLogs', updatedAt: false, indexes: [{ fields: ['entity', 'entityId'] }, { fields: ['createdAt'] }] }
);

module.exports = AuditLog;
