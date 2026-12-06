// Date helpers for the calendar screens. Dates are "YYYY-MM-DD" strings in clinic (Manila) time.

export const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dayOfWeek = (dateStr) => new Date(`${dateStr}T00:00:00Z`).getUTCDay(); // 0 = Sunday
export const weekStart = (dateStr) => addDays(dateStr, -dayOfWeek(dateStr)); // weeks start on Sunday
export const weekDays = (dateStr) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(dateStr), i));

// 6 rows x 7 days covering the whole month (with days from the months around it).
export function monthGrid(monthStr) {
  const first = weekStart(`${monthStr}-01`);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export const toMin = (hhmm) => {
  const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
  return h * 60 + m;
};
export const fromMin = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// One colour per doctor (by position in the doctor list).
const DOCTOR_COLORS = ['#7a1890', '#1d6fb8', '#1f8a4c', '#c26a00', '#b8326e', '#4b5bd6'];
export const doctorColor = (doctors, doctorId) => {
  const i = (doctors || []).findIndex((d) => d.id === doctorId);
  return DOCTOR_COLORS[(i < 0 ? 0 : i) % DOCTOR_COLORS.length];
};

export const LEAVE_TYPE_LABELS = {
  vacation: 'Vacation leave', sick: 'Sick leave', personal: 'Personal leave', emergency: 'Emergency leave', training: 'Training / seminar', other: 'Other',
};

// "Whole day", "Morning off (9:00–13:00)"… text for one leave row.
export function leavePart(l, fmtTime) {
  if (l.allDay) return l.startDate === l.endDate ? 'Whole day' : 'Whole days';
  return `${fmtTime(l.startTime)} – ${fmtTime(l.endTime)}`;
}

// Approved / pending leave of one doctor on one date.
export const leavesOn = (leaves, doctorId, date) => (leaves || []).filter(
  (l) => (doctorId == null || l.doctorId === doctorId) && l.startDate <= date && l.endDate >= date && ['approved', 'pending'].includes(l.status),
);

// Morning / afternoon presets for a half-day leave, from the clinic's hours that weekday.
export function halfDays(clinicDay) {
  if (!clinicDay || !clinicDay.isOpen) return null;
  const open = clinicDay.openTime.slice(0, 5);
  const close = clinicDay.closeTime.slice(0, 5);
  const split = clinicDay.breakStart ? clinicDay.breakStart.slice(0, 5) : '13:00';
  const resume = clinicDay.breakEnd ? clinicDay.breakEnd.slice(0, 5) : split;
  return { morning: { start: open, end: split }, afternoon: { start: resume, end: close } };
}
