// Validation and shaping for a 7-day weekly schedule (clinic hours or a doctor's own hours).
const AppError = require('./AppError');
const { isValidTimeStr, toMinutes, normTime } = require('./time');

const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const shapeDay = (s) => ({
  dayOfWeek: s.dayOfWeek,
  isOpen: s.isOpen,
  openTime: normTime(s.openTime),
  closeTime: normTime(s.closeTime),
  breakStart: normTime(s.breakStart),
  breakEnd: normTime(s.breakEnd),
});

// body.days: [ {dayOfWeek, isOpen, openTime, closeTime, breakStart, breakEnd} x7 ]
function parseWeek(days) {
  if (!Array.isArray(days) || days.length !== 7) {
    throw new AppError(400, 'Please set the hours for all 7 days of the week.', 'VALIDATION_ERROR');
  }

  const errors = {};
  const clean = days.map((d, i) => {
    const day = d && typeof d === 'object' ? d : {};
    const dow = Number(day.dayOfWeek);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) errors[`day${i}`] = 'Invalid day of week';
    const isOpen = day.isOpen === true;
    const out = { dayOfWeek: dow, isOpen };
    const label = DAY_LABELS[dow] || `Day ${i}`;

    const open = day.openTime || '09:00';
    const close = day.closeTime || '17:00';
    if (!isValidTimeStr(open) || !isValidTimeStr(close)) errors[`day${dow}`] = `${label}: use HH:MM times`;
    else if (isOpen && toMinutes(open) >= toMinutes(close)) errors[`day${dow}`] = `${label}: closing time must be after opening time`;
    out.openTime = open;
    out.closeTime = close;

    const hasBreak = day.breakStart || day.breakEnd;
    if (hasBreak) {
      if (!isValidTimeStr(day.breakStart) || !isValidTimeStr(day.breakEnd)) errors[`day${dow}`] = `${label}: enter both break start and end`;
      else if (toMinutes(day.breakStart) >= toMinutes(day.breakEnd)) errors[`day${dow}`] = `${label}: break end must be after break start`;
      else if (isOpen && (toMinutes(day.breakStart) < toMinutes(open) || toMinutes(day.breakEnd) > toMinutes(close))) errors[`day${dow}`] = `${label}: break must be inside the working hours`;
      out.breakStart = day.breakStart;
      out.breakEnd = day.breakEnd;
    } else {
      out.breakStart = null;
      out.breakEnd = null;
    }
    return out;
  });

  if (new Set(clean.map((d) => d.dayOfWeek)).size !== 7) errors.days = 'Each day of the week must appear exactly once';
  if (Object.keys(errors).length) throw new AppError(400, 'Please correct the weekly hours and try again.', 'VALIDATION_ERROR', errors);
  return clean;
}

module.exports = { parseWeek, shapeDay, DAY_LABELS };
