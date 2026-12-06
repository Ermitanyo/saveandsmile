const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// One phone call (or attempt) the front desk made about an appointment, e.g. when the patient is late.
// A manual no-show needs at least one logged call first.
const OUTCOMES = ['coming_late', 'wants_reschedule', 'wants_cancel', 'no_answer', 'wrong_number', 'other'];

const ContactLog = sequelize.define(
  'ContactLog',
  {
    appointmentId: { type: DataTypes.INTEGER, allowNull: false },
    staffId: { type: DataTypes.INTEGER, allowNull: false },   // who called
    outcome: { type: DataTypes.STRING(20), allowNull: false, validate: { isIn: [OUTCOMES] } },
    etaMinutes: { type: DataTypes.INTEGER, allowNull: true }, // "coming late": arriving in about N minutes
    note: { type: DataTypes.STRING(255), allowNull: true },
  },
  { tableName: 'ContactLogs', indexes: [{ fields: ['appointmentId'] }] }
);

ContactLog.OUTCOMES = OUTCOMES;
module.exports = ContactLog;
