const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// A login account. Who RECEIVES care is a PatientRecord (see PatientRecord.js):
// an adult patient's account is linked to their own record, and a guardian's account
// manages the records of their dependents. Minors never have their own login.
const ROLES = ['patient', 'staff', 'doctor'];

const User = sequelize.define(
  'User',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false, validate: { notEmpty: true } },
    email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(100), allowNull: false },
    phone: { type: DataTypes.STRING(30), allowNull: true },
    role: { type: DataTypes.ENUM(...ROLES), allowNull: false, defaultValue: 'patient' },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  {
    tableName: 'Users',
    // The password hash is never selected unless we ask for the "withPassword" scope (login only).
    defaultScope: { attributes: { exclude: ['passwordHash'] } },
    scopes: { withPassword: { attributes: { exclude: [] } } },
  }
);

// Safety net: never serialize the hash, even by accident.
User.prototype.toJSON = function toJSON() {
  const values = { ...this.get({ plain: true }) };
  delete values.passwordHash;
  return values;
};

User.ROLES = ROLES;
module.exports = User;
