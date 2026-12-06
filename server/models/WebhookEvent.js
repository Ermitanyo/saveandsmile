const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Every Xendit webhook event we accepted ("<payment session id>:<event>"). Xendit may send the
// same event more than once; the unique eventId lets us process each event exactly once.
const WebhookEvent = sequelize.define(
  'WebhookEvent',
  {
    provider: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'xendit' },
    eventId: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    type: { type: DataTypes.STRING(80), allowNull: false },
    outcome: { type: DataTypes.STRING(255), allowNull: true },
  },
  { tableName: 'WebhookEvents', updatedAt: false }
);

module.exports = WebhookEvent;
