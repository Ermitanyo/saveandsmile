const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// One payment attempt for an appointment's booking fee.
//   online  = paid on Xendit's payment page (card, GCash, Maya, ...)
//   cash / gcash / bank = recorded by the front desk (money received in person or by transfer)
//   waived  = a doctor decided no fee is due
const METHODS = ['online', 'cash', 'gcash', 'bank', 'waived'];
const STATUSES = ['pending', 'paid', 'expired', 'failed', 'refunded', 'waived'];

const Payment = sequelize.define(
  'Payment',
  {
    appointmentId: { type: DataTypes.INTEGER, allowNull: false },
    method: { type: DataTypes.ENUM(...METHODS), allowNull: false },
    status: { type: DataTypes.ENUM(...STATUSES), allowNull: false, defaultValue: 'pending' },
    amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false }, // pesos
    currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'PHP' },
    // Xendit (online only): payment session id "ps-...", page URL, payment id "py-..."
    checkoutSessionId: { type: DataTypes.STRING(80), allowNull: true, unique: true },
    checkoutUrl: { type: DataTypes.TEXT, allowNull: true },
    providerPaymentId: { type: DataTypes.STRING(80), allowNull: true },
    // Who recorded it (manual payments, waivers, refunds) and an official receipt / reference number
    recordedById: { type: DataTypes.INTEGER, allowNull: true },
    reference: { type: DataTypes.STRING(80), allowNull: true },
    notes: { type: DataTypes.STRING(255), allowNull: true },
    paidAt: { type: DataTypes.DATE, allowNull: true },
    refundedAt: { type: DataTypes.DATE, allowNull: true },
    providerRefundId: { type: DataTypes.STRING(80), allowNull: true },
    // Why a doctor waived or refunded (paymentRules.WAIVER_REASONS), e.g. 'medical', 'clinic_error'
    reasonCategory: { type: DataTypes.STRING(20), allowNull: true },
  },
  { tableName: 'Payments', indexes: [{ fields: ['appointmentId'] }, { fields: ['status'] }] }
);

Payment.METHODS = METHODS;
Payment.STATUSES = STATUSES;
module.exports = Payment;
