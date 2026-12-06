const { Setting } = require('../models');

// Booking rules the lead doctor can change. Defaults apply until a value is saved.
const DEFAULTS = {
  slotIntervalMinutes: 30,    // how often a new appointment can start
  minNoticeHours: 2,          // patients must book at least this far ahead
  maxAdvanceDays: 60,         // patients can book at most this far ahead
  cancellationCutoffHours: 24,// later than this before the visit = late cancellation (fee forfeited), no self-reschedule
  maxActivePerPatient: 3,     // open appointments one patient record may hold
  bookingFeeEnabled: 1,       // 1 = online bookings must pay the flat booking fee, 0 = off
  bookingFeeAmount: 200,      // PHP, flat per appointment
  holdMinutes: 30,            // an unpaid online booking holds the slot this long
};

const LIMITS = {
  slotIntervalMinutes: [15, 120],
  minNoticeHours: [0, 168],
  maxAdvanceDays: [1, 365],
  cancellationCutoffHours: [0, 168],
  maxActivePerPatient: [1, 20],
  bookingFeeEnabled: [0, 1],
  bookingFeeAmount: [1, 100000],  // PHP
  holdMinutes: [10, 240],
};

async function getSettings(options = {}) {
  const rows = await Setting.findAll(options);
  const result = { ...DEFAULTS };
  rows.forEach((r) => {
    if (r.key in DEFAULTS && Number.isFinite(Number(r.value))) result[r.key] = Number(r.value);
  });
  return result;
}

module.exports = { getSettings, DEFAULTS, LIMITS };
