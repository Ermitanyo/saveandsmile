const { Op } = require('sequelize');
const models = require('../models');
const { Appointment, Service, PatientRecord, Notification } = models;
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/respond');
const { manilaDate, dayRange, toInstant, addDays } = require('../utils/time');
const { getSettings } = require('../services/settingsService');
const { ACTIVE_STATUSES } = require('../services/slotEngine');
const { serializeAppointment, appointmentIncludes } = require('../services/appointmentSerializer');
const { accessibleRecordIds } = require('../services/patientAccess');

// Patient / guardian: appointments of every record this account manages.
exports.patient = asyncHandler(async (req, res) => {
  const now = new Date();
  const settings = await getSettings();
  const rows = await Appointment.findAll({
    where: { patientRecordId: { [Op.in]: await accessibleRecordIds(req.user) } },
    include: appointmentIncludes(models),
    order: [['startAt', 'ASC']],
    limit: 500,
  });
  const all = rows.map((r) => serializeAppointment(r, req.user, settings, now));
  const isUpcoming = (a) => ACTIVE_STATUSES.includes(a.status) && new Date(a.endAt) > now;

  const upcoming = all.filter(isUpcoming);
  const history = all.filter((a) => !isUpcoming(a)).reverse(); // newest first
  const unreadNotifications = await Notification.count({ where: { userId: req.user.id, isRead: false } });
  return ok(res, { upcoming, history, unreadNotifications });
});

// Staff and doctors. The lead doctor also gets a per-service breakdown.
exports.staff = asyncHandler(async (req, res) => {
  const now = new Date();
  const settings = await getSettings();
  const today = manilaDate(now);
  const [todayStart, todayEnd] = dayRange(today);
  const monthStr = today.slice(0, 7);
  const monthStart = toInstant(`${monthStr}-01`, '00:00');
  const nextMonthStart = toInstant(`${addDays(`${monthStr}-28`, 4).slice(0, 7)}-01`, '00:00');
  const include = appointmentIncludes(models);

  const [todayRows, pendingRows, monthRows, totalPatients, upcomingCount] = await Promise.all([
    Appointment.findAll({ where: { startAt: { [Op.gte]: todayStart, [Op.lt]: todayEnd } }, include, order: [['startAt', 'ASC']] }),
    Appointment.findAll({ where: { status: 'pending' }, include, order: [['startAt', 'ASC']], limit: 100 }),
    Appointment.findAll({ where: { startAt: { [Op.gte]: monthStart, [Op.lt]: nextMonthStart } }, attributes: ['status', 'serviceId'] }),
    PatientRecord.count(),
    Appointment.count({ where: { status: { [Op.in]: ['confirmed', 'rescheduled'] }, startAt: { [Op.gte]: now } } }),
  ]);

  const month = { total: 0 };
  Appointment.STATUSES.forEach((s) => { month[s] = 0; });
  const perService = new Map();
  monthRows.forEach((r) => {
    month[r.status] += 1;
    month.total += 1;
    if (!['cancelled', 'expired'].includes(r.status)) perService.set(r.serviceId, (perService.get(r.serviceId) || 0) + 1);
  });

  const data = {
    today,
    todayAppointments: todayRows.map((r) => serializeAppointment(r, req.user, settings, now)),
    pendingRequests: pendingRows.map((r) => serializeAppointment(r, req.user, settings, now)),
    stats: { month, totalPatients, upcomingConfirmed: upcomingCount },
  };

  if (req.user.isLeadDoctor) {
    const services = await Service.findAll({ attributes: ['id', 'name'] });
    data.byService = services
      .map((s) => ({ serviceId: s.id, name: s.name, count: perService.get(s.id) || 0 }))
      .sort((a, b) => b.count - a.count);
  }
  return ok(res, data);
});
