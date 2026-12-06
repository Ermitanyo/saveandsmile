// Date and time helpers. The clinic works in Philippine time (UTC+8), and the API already
// sends clinic-local "date" and "startTime" strings, so we only format those strings here.
const OFFSET_MS = 8 * 3600 * 1000;

export const todayManila = () => new Date(Date.now() + OFFSET_MS).toISOString().slice(0, 10);
export const monthOf = (dateStr) => dateStr.slice(0, 7);

export function addMonths(monthStr, n) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function fmtDate(dateStr, opts = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('en-PH', { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function fmtMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1, 12)));
}

export function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const fmtDateTimeFromIso = (iso) => {
  const shifted = new Date(new Date(iso).getTime() + OFFSET_MS).toISOString();
  return `${fmtDate(shifted.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}, ${fmtTime(shifted.slice(11, 16))}`;
};

export function ageFrom(birthDate) {
  if (!birthDate) return '';
  const today = todayManila();
  let age = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  if (today.slice(5) < birthDate.slice(5)) age -= 1;
  return age >= 0 ? String(age) : '';
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const STATUS_LABELS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  rescheduled: 'Rescheduled',
  arrived: 'Arrived',
  in_progress: 'With the doctor',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
  expired: 'Expired (unpaid)',
};

export const peso = (n) => (n === null || n === undefined || n === '' ? '' : `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);
