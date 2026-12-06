// Pure availability logic (no database access) so it can be unit-tested on its own.
// Both the "show available slots" screen and the "book this slot" request use these
// same functions, so the backend never trusts the browser about what is free.
const {
  toMinutes, fromMinutes, toInstant, manilaDate, addDays, normTime,
} = require('../utils/time');

// Appointments in these statuses occupy the doctor's chair.
const ACTIVE_STATUSES = ['pending', 'confirmed', 'rescheduled', 'arrived', 'in_progress'];

const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && aEnd > bStart;

const breakOf = (s) => (s && s.breakStart && s.breakEnd
  ? { start: normTime(s.breakStart), end: normTime(s.breakEnd) } : null);

/**
 * A doctor can only see patients while the clinic is open AND the doctor works.
 * Returns the overlap of the two days, keeping both lunch breaks.
 * @returns {{ isOpen, openTime, closeTime, breaks: Array<{start,end}> }}
 */
function effectiveSchedule(clinicDay, doctorDay) {
  if (!clinicDay || !clinicDay.isOpen || !doctorDay || !doctorDay.isOpen) return { isOpen: false, breaks: [] };
  const open = Math.max(toMinutes(normTime(clinicDay.openTime)), toMinutes(normTime(doctorDay.openTime)));
  const close = Math.min(toMinutes(normTime(clinicDay.closeTime)), toMinutes(normTime(doctorDay.closeTime)));
  if (open >= close) return { isOpen: false, breaks: [] };
  return {
    isOpen: true,
    openTime: fromMinutes(open),
    closeTime: fromMinutes(close),
    breaks: [breakOf(clinicDay), breakOf(doctorDay)].filter(Boolean),
  };
}

/**
 * Free start times for ONE doctor on one day.
 * @param {object}  p
 * @param {string}  p.date             "YYYY-MM-DD" (clinic local date)
 * @param {number}  p.durationMinutes  length of the chosen service
 * @param {object}  p.schedule         { isOpen, openTime, closeTime, breaks[] } (or breakStart/breakEnd)
 * @param {boolean} p.isBlocked        clinic holiday or the doctor's day off
 * @param {Array}   p.appointments     this doctor's active appointments that day: [{ startAt, endAt }]
 * @param {object}  p.settings         { slotIntervalMinutes, minNoticeHours, maxAdvanceDays }
 * @param {Date}    p.now
 * @param {boolean} p.bypassRules      true for clinic staff (walk-ins): skips minimum notice and advance limit
 * @returns {Array<{ startTime, endTime, startAt, endAt }>}
 */
function computeSlots({
  date, durationMinutes, schedule, isBlocked, appointments, settings, now, bypassRules = false,
}) {
  if (isBlocked || !schedule || !schedule.isOpen) return [];

  const today = manilaDate(now);
  if (date < today) return [];
  if (!bypassRules && date > addDays(today, settings.maxAdvanceDays)) return [];

  const open = toMinutes(normTime(schedule.openTime));
  const close = toMinutes(normTime(schedule.closeTime));
  const breaks = (schedule.breaks || [breakOf(schedule)].filter(Boolean))
    .map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) }));
  const interval = settings.slotIntervalMinutes;
  const earliest = now.getTime() + settings.minNoticeHours * 3600 * 1000;

  const slots = [];
  for (let start = open; start + durationMinutes <= close; start += interval) {
    const end = start + durationMinutes;

    // lunch / breaks
    if (breaks.some((b) => overlaps(start, end, b.start, b.end))) continue;

    const startAt = toInstant(date, fromMinutes(start));
    const endAt = toInstant(date, fromMinutes(end));

    if (bypassRules) {
      if (endAt.getTime() <= now.getTime()) continue; // already over
    } else if (startAt.getTime() < earliest) {
      continue; // too soon (minimum notice) or in the past
    }

    if (appointments.some((a) => overlaps(startAt, endAt, new Date(a.startAt), new Date(a.endAt)))) continue;

    slots.push({
      startTime: fromMinutes(start),
      endTime: fromMinutes(end),
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
    });
  }
  return slots;
}

/**
 * Merge per-doctor slot lists for "first available": one entry per start time with
 * the doctors who are free then. Input: [{ doctorId, slots: [...] }]
 */
function mergeDoctorSlots(perDoctor) {
  const byTime = new Map();
  perDoctor.forEach(({ doctorId, slots }) => {
    slots.forEach((s) => {
      if (!byTime.has(s.startTime)) byTime.set(s.startTime, { ...s, doctorIds: [] });
      byTime.get(s.startTime).doctorIds.push(doctorId);
    });
  });
  return [...byTime.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/**
 * "First available": among the doctors free at the chosen time, prefer the one with the
 * fewest bookings that day; ties go to the lower doctor id so the choice is predictable.
 * @param {Array<{doctorId:number, bookingsThatDay:number}>} candidates
 * @returns {number|null} doctorId
 */
function chooseDoctor(candidates) {
  if (!candidates.length) return null;
  const sorted = [...candidates].sort((a, b) => (a.bookingsThatDay - b.bookingsThatDay) || (a.doctorId - b.doctorId));
  return sorted[0].doctorId;
}

module.exports = {
  computeSlots, effectiveSchedule, mergeDoctorSlots, chooseDoctor, ACTIVE_STATUSES, overlaps,
};
