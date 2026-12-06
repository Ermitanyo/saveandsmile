const { Op } = require('sequelize');
const { DoctorLeave, User, DoctorProfile, Appointment, PatientRecord, Service } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { manilaDate, manilaTime, isValidDateStr, dayRange, toInstant } = require('../utils/time');
const { checkLeave, leavesOverlap, autoApproved } = require('../services/leaveRules');
const { ACTIVE_STATUSES } = require('../services/slotEngine');
const { audit } = require('../services/auditService');

const include = [
  { model: User, as: 'doctor', attributes: ['id'], include: [{ model: DoctorProfile, as: 'doctorProfile', attributes: ['displayName'] }] },
  { model: User, as: 'reviewedBy', attributes: ['id', 'name'] },
];

// Who sees what: the lead doctor sees everything; a doctor sees all of their own requests;
// everyone else in the clinic sees only approved leave (without the private reason).
function present(row, viewer) {
  const j = row.toJSON();
  const out = {
    ...j,
    doctorName: j.doctor && j.doctor.doctorProfile ? j.doctor.doctorProfile.displayName : null,
    reviewedByName: j.reviewedBy ? j.reviewedBy.name : null,
  };
  delete out.doctor; delete out.reviewedBy;
  if (!viewer.isLeadDoctor && viewer.id !== j.doctorId) { delete out.reason; delete out.reviewNote; }
  return out;
}

// Active appointments that fall inside a leave period: staff must move them once it is approved.
async function affectedAppointments(leave) {
  const from = leave.allDay ? dayRange(leave.startDate)[0] : toInstant(leave.startDate, leave.startTime);
  const to = leave.allDay ? dayRange(leave.endDate)[1] : toInstant(leave.startDate, leave.endTime);
  const rows = await Appointment.findAll({
    where: { doctorId: leave.doctorId, status: { [Op.in]: ACTIVE_STATUSES }, startAt: { [Op.lt]: to }, endAt: { [Op.gt]: from } },
    include: [{ model: PatientRecord, as: 'patient', attributes: ['fullName'] }, { model: Service, as: 'service', attributes: ['name'] }],
    order: [['startAt', 'ASC']],
  });
  return rows.map((a) => ({
    id: a.id, date: manilaDate(a.startAt), startTime: manilaTime(a.startAt), patientName: a.patient && a.patient.fullName, service: a.service && a.service.name, status: a.status,
  }));
}

async function loadLeave(req) {
  const row = await DoctorLeave.findByPk(parseId(req.params.id, 'leave ID'), { include });
  if (!row) throw new AppError(404, 'We could not find this leave request.', 'NOT_FOUND');
  return row;
}

// GET /api/leave?from=YYYY-MM-DD&to=YYYY-MM-DD&doctorId=&status=
exports.list = asyncHandler(async (req, res) => {
  const { from, to, doctorId, status } = req.query;
  if (from !== undefined && !isValidDateStr(from)) throw new AppError(400, 'Please enter a valid start date.', 'VALIDATION_ERROR');
  if (to !== undefined && !isValidDateStr(to)) throw new AppError(400, 'Please enter a valid end date.', 'VALIDATION_ERROR');
  const where = {};
  if (from) where.endDate = { [Op.gte]: from };
  if (to) where.startDate = { [Op.lte]: to };
  if (doctorId) where.doctorId = doctorId === 'me' ? req.user.id : parseId(doctorId, 'doctor ID');
  if (status) where.status = { [Op.in]: String(status).split(',').filter((s) => DoctorLeave.STATUSES.includes(s)) };
  if (!req.user.isLeadDoctor) {
    // Own requests in any status, other doctors' approved leave only.
    where[Op.or] = [{ doctorId: req.user.id }, { status: 'approved' }];
  }
  const rows = await DoctorLeave.findAll({ where, include, order: [['startDate', 'ASC'], ['id', 'ASC']], limit: 500 });
  return ok(res, rows.map((r) => present(r, req.user)));
});

// POST /api/leave  { doctorId?, startDate, endDate?, allDay, startTime?, endTime?, leaveType, reason? }
// A doctor files for themselves (pending). The lead doctor's own leave, and leave the lead doctor
// enters for another doctor (e.g. they called in sick), is approved at once.
exports.create = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('leaveType', DoctorLeave.LEAVE_TYPES, { label: 'Type of leave' }).string('reason', { label: 'Reason', required: false, max: 255 });
  const data = v.done();
  const doctorId = req.body.doctorId === undefined || req.body.doctorId === 'me' ? req.user.id : parseId(req.body.doctorId, 'doctor ID');
  if (doctorId !== req.user.id && !req.user.isLeadDoctor) throw new AppError(403, 'Only the lead doctor can file leave for another doctor.', 'FORBIDDEN');
  if (!(await User.findOne({ where: { id: doctorId, role: 'doctor' } }))) throw new AppError(404, 'We could not find this doctor.', 'NOT_FOUND');

  const check = checkLeave({ ...req.body, allDay: req.body.allDay !== false, today: manilaDate(new Date()) });
  if (!check.ok) throw new AppError(400, 'Please check the dates and times.', 'VALIDATION_ERROR', check.errors);

  const open = await DoctorLeave.findAll({
    where: { doctorId, status: { [Op.in]: ['pending', 'approved'] }, startDate: { [Op.lte]: check.value.endDate }, endDate: { [Op.gte]: check.value.startDate } },
  });
  if (open.some((l) => leavesOverlap(l, check.value))) {
    throw new AppError(409, 'There is already a leave request for this time. Withdraw it first if you want to change it.', 'DUPLICATE');
  }

  const approvedNow = autoApproved({ actor: req.user });
  const row = await DoctorLeave.create({
    ...check.value, doctorId, leaveType: data.leaveType, reason: data.reason, requestedById: req.user.id,
    status: approvedNow ? 'approved' : 'pending',
    reviewedById: approvedNow ? req.user.id : null, reviewedAt: approvedNow ? new Date() : null,
  });
  await audit({ actor: req.user, action: 'leave.request', entity: 'DoctorLeave', entityId: row.id, summary: `${data.leaveType} ${check.value.startDate}${check.value.endDate !== check.value.startDate ? `..${check.value.endDate}` : ''} (${row.status})` });
  const affected = await affectedAppointments(row);
  await row.reload({ include });
  return created(res, { ...present(row, req.user), affected },
    approvedNow ? 'Leave saved and approved' : 'Leave request sent to the lead doctor');
});

// PATCH /api/leave/:id/review  { decision: approved | rejected, note? }  (lead doctor)
exports.review = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('decision', ['approved', 'rejected'], { label: 'Decision' }).string('note', { label: 'Note', required: false, max: 255 });
  const data = v.done();
  const row = await loadLeave(req);
  if (row.status !== 'pending') throw new AppError(409, `This request is already ${row.status}.`, 'INVALID_TRANSITION');
  if (data.decision === 'rejected' && !data.note) throw new AppError(400, 'Please tell the doctor why.', 'VALIDATION_ERROR', { note: 'Required when rejecting' });
  await row.update({ status: data.decision, reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: data.note || null });
  await audit({ actor: req.user, action: `leave.${data.decision}`, entity: 'DoctorLeave', entityId: row.id, summary: `Leave ${data.decision}` });
  const affected = data.decision === 'approved' ? await affectedAppointments(row) : [];
  await row.reload({ include });
  return ok(res, { ...present(row, req.user), affected },
    data.decision === 'approved'
      ? (affected.length ? `Approved. ${affected.length} appointment(s) in this time need to be moved.` : 'Leave approved')
      : 'Leave rejected');
});

// PATCH /api/leave/:id/cancel  (the doctor withdraws their own request, or the lead doctor cancels)
exports.cancel = asyncHandler(async (req, res) => {
  const row = await loadLeave(req);
  if (row.doctorId !== req.user.id && !req.user.isLeadDoctor) throw new AppError(403, 'You can only withdraw your own leave.', 'FORBIDDEN');
  if (!['pending', 'approved'].includes(row.status)) throw new AppError(409, `This request is already ${row.status}.`, 'INVALID_TRANSITION');
  if (row.endDate < manilaDate(new Date())) throw new AppError(409, 'This leave is already over.', 'INVALID_TRANSITION');
  await row.update({ status: 'cancelled' });
  await audit({ actor: req.user, action: 'leave.cancel', entity: 'DoctorLeave', entityId: row.id, summary: 'Leave withdrawn' });
  return ok(res, present(row, req.user), 'Leave withdrawn. Patients can book these times again.');
});

// GET /api/leave/:id/affected  (appointments inside this leave)
exports.affected = asyncHandler(async (req, res) => {
  const row = await loadLeave(req);
  if (row.doctorId !== req.user.id && !req.user.isLeadDoctor) throw new AppError(403, 'Not allowed.', 'FORBIDDEN');
  return ok(res, await affectedAppointments(row));
});
