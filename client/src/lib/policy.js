// Labels for the clinic's appointment policy. Same keys as the server
// (server/services/paymentRules.js WAIVER_REASONS, server/models/ContactLog.js OUTCOMES).

export const WAIVER_REASONS = {
  medical: 'Medical emergency / hospitalization',
  bereavement: 'Death in the family',
  weather: 'Typhoon / class or work suspension',
  clinic_error: 'Clinic error',
  courtesy: 'First-time courtesy (once a year)',
  other: 'Other (explain in the note)',
};

export const CALL_OUTCOMES = {
  coming_late: 'Coming late',
  wants_reschedule: 'Wants to reschedule',
  wants_cancel: 'Wants to cancel',
  no_answer: 'No answer',
  wrong_number: 'Wrong number',
  other: 'Other',
};

export const SOURCE_LABELS = { online: 'Online', phone: 'Phone', walk_in: 'Walk-in' };

export const TIMING_LABELS = { upcoming: 'Upcoming', late: 'Late', overdue: 'Overdue' };
