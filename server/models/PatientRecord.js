const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// The person who RECEIVES care, plus the digital version of the clinic's paper
// "Patient Information" form. userId is set only for an adult who has their own login;
// it is null for minors and for walk-in patients without an account.
const PatientRecord = sequelize.define(
  'PatientRecord',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: true, unique: true },
    fullName: { type: DataTypes.STRING(120), allowNull: false, validate: { notEmpty: true } },
    birthDate: { type: DataTypes.DATEONLY, allowNull: true },
    sex: { type: DataTypes.ENUM('female', 'male', 'other'), allowNull: true },
    phone: { type: DataTypes.STRING(30), allowNull: true },
    email: { type: DataTypes.STRING(255), allowNull: true },
    civilStatus: { type: DataTypes.STRING(30), allowNull: true },
    occupation: { type: DataTypes.STRING(120), allowNull: true },
    address: { type: DataTypes.STRING(255), allowNull: true },
    telephone: { type: DataTypes.STRING(30), allowNull: true },
    officeAddress: { type: DataTypes.STRING(255), allowNull: true },
    officeTelephone: { type: DataTypes.STRING(30), allowNull: true },
    responsiblePerson: { type: DataTypes.STRING(120), allowNull: true },
    emergencyContactName: { type: DataTypes.STRING(120), allowNull: true },
    emergencyContactPhone: { type: DataTypes.STRING(30), allowNull: true },
    // For minors without a linked guardian account (e.g. walk-ins): who brings them.
    guardianName: { type: DataTypes.STRING(120), allowNull: true },
    guardianRelationship: { type: DataTypes.STRING(60), allowNull: true },
    guardianPhone: { type: DataTypes.STRING(30), allowNull: true },
    // Set by staff: an adult who still needs a guardian to book for them.
    dependentAdult: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    // Why a dependent adult needs someone to book for them: elderly, disability or other.
    careNeed: { type: DataTypes.STRING(20), allowNull: true },
    // Medical history checkboxes from the paper form (keys, see utils/profileFields.js)
    medicalHistory: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    medicalOther: { type: DataTypes.STRING(255), allowNull: true },
    medications: { type: DataTypes.STRING(255), allowNull: true },
    allergyFood: { type: DataTypes.STRING(255), allowNull: true },
    allergyDrug: { type: DataTypes.STRING(255), allowNull: true },
    hospitalizationNotes: { type: DataTypes.STRING(255), allowNull: true },
    physicianName: { type: DataTypes.STRING(120), allowNull: true },
    physicianContact: { type: DataTypes.STRING(120), allowNull: true },
    // Dental history checkboxes from the paper form
    dentalHistory: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    gingivitisSeverity: { type: DataTypes.ENUM('mild', 'moderate', 'severe'), allowNull: true },
    lastDentalVisit: { type: DataTypes.STRING(120), allowNull: true },
    // Consent to store this information (Data Privacy Act). Treatment consent is still signed at the clinic.
    privacyConsent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    // 3+ no-shows pause online booking; a doctor can allow it again for this patient.
    onlineBookingOverride: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    privacyConsentAt: { type: DataTypes.DATE, allowNull: true },
    createdById: { type: DataTypes.INTEGER, allowNull: true },
    // "Pending verification" until the clinic checks a valid ID (usually at the first check-in;
    // a child's through the parent's ID and birth certificate). Records imported from the clinic's
    // own files count as verified.
    identityVerifiedAt: { type: DataTypes.DATE, allowNull: true },
    identityVerifiedById: { type: DataTypes.INTEGER, allowNull: true },
    // Old paper / spreadsheet records brought in by an import
    legacyNo: { type: DataTypes.STRING(40), allowNull: true },   // the clinic's chart or file number
    importedAt: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'PatientRecords', indexes: [{ fields: ['fullName'] }, { fields: ['birthDate'] }, { fields: ['legacyNo'] }] }
);

module.exports = PatientRecord;
