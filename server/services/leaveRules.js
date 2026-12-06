// Pure rules for doctors' leave (no database). Tested in tests/leave.test.js.
const { isValidDateStr, isValidTimeStr, toMinutes, addDays } = require('../utils/time');

const MAX_LEAVE_DAYS = 60;

/**
 * Check a leave request. Returns { ok: true, value } or { ok: false, errors }.
 * input: { startDate, endDate?, allDay, startTime?, endTime?, today }
 */
function checkLeave({ startDate, endDate, allDay, startTime, endTime, today }) {
  const errors = {};
  const end = endDate || startDate;
  if (!isValidDateStr(startDate)) errors.startDate = 'Choose a date';
  else if (startDate < today) errors.startDate = 'Choose today or a future date';
  if (!isValidDateStr(end)) errors.endDate = 'Choose an end date';
  else if (isValidDateStr(startDate) && end < startDate) errors.endDate = 'The end date is before the start date';
  else if (isValidDateStr(startDate) && end > addDays(startDate, MAX_LEAVE_DAYS - 1)) errors.endDate = `At most ${MAX_LEAVE_DAYS} days in one request`;
  if (!allDay) {
    if (end !== startDate) errors.endDate = 'Part-day leave is for one date only';
    if (!isValidTimeStr(startTime)) errors.startTime = 'Choose a start time';
    if (!isValidTimeStr(endTime)) errors.endTime = 'Choose an end time';
    if (isValidTimeStr(startTime) && isValidTimeStr(endTime) && toMinutes(endTime) <= toMinutes(startTime)) errors.endTime = 'The end time must be after the start time';
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { startDate, endDate: end, allDay: Boolean(allDay), startTime: allDay ? null : startTime, endTime: allDay ? null : endTime },
  };
}

/**
 * What approved leave means for one doctor on one date:
 * { offAllDay: boolean, windows: [{ start, end }] } (windows = part-day leave, treated like breaks).
 */
function leaveOn(leaves, date) {
  const today = leaves.filter((l) => l.status === 'approved' && l.startDate <= date && l.endDate >= date);
  return {
    offAllDay: today.some((l) => l.allDay),
    windows: today.filter((l) => !l.allDay).map((l) => ({ start: l.startTime, end: l.endTime })),
  };
}

/** Do two leave periods overlap (same doctor)? Used to refuse duplicate requests. */
function leavesOverlap(a, b) {
  if (a.startDate > b.endDate || b.startDate > a.endDate) return false;
  if (a.allDay || b.allDay) return true;
  return toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);
}

/** Lead doctor's own requests, and leave the lead doctor enters for someone, need no approval. */
const autoApproved = ({ actor }) => Boolean(actor && actor.isLeadDoctor);

module.exports = { checkLeave, leaveOn, leavesOverlap, autoApproved, MAX_LEAVE_DAYS };
