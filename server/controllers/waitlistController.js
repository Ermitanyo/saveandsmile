const models = require('../models');
const { WaitlistEntry, PatientRecord, Service, User, DoctorProfile } = models;
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/respond');
const { Validator, parseId } = require('../utils/validate');
const { manilaDate, isValidDateStr } = require('../utils/time');
const { audit } = require('../services/auditService');

// Today's walk-in wait list (front desk). Emergencies first, then in the order they came in.
const include = [
  { model: PatientRecord, as: 'patient', attributes: ['id', 'fullName', 'phone', 'birthDate'] },
  { model: Service, as: 'service', attributes: ['id', 'name', 'durationMinutes'] },
  { model: User, as: 'doctor', attributes: ['id'], include: [{ model: DoctorProfile, as: 'doctorProfile', attributes: ['displayName'] }] },
];
const present = (e) => {
  const j = e.toJSON();
  return { ...j, doctorName: j.doctor && j.doctor.doctorProfile ? j.doctor.doctorProfile.displayName : null, doctor: undefined };
};

// GET /api/waitlist?date=YYYY-MM-DD (default today)
exports.list = asyncHandler(async (req, res) => {
  const date = req.query.date || manilaDate(new Date());
  if (!isValidDateStr(date)) throw new AppError(400, 'Please enter a valid date.', 'VALIDATION_ERROR');
  const rows = await WaitlistEntry.findAll({
    where: { date }, include, order: [['isEmergency', 'DESC'], ['createdAt', 'ASC']],
  });
  return ok(res, rows.map(present));
});

// POST /api/waitlist  { patientRecordId, serviceId, doctorId, isEmergency?, note? }
exports.add = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.integer('patientRecordId', { label: 'Patient' }).integer('serviceId', { label: 'Service' })
    .integer('doctorId', { label: 'Doctor' }).string('note', { label: 'Note', required: false, max: 255 });
  const data = v.done();
  if (!(await PatientRecord.findByPk(data.patientRecordId))) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
  const row = await WaitlistEntry.create({
    ...data, date: manilaDate(new Date()), isEmergency: req.body.isEmergency === true, addedById: req.user.id,
  });
  await audit({ actor: req.user, action: 'waitlist.add', entity: 'WaitlistEntry', entityId: row.id, summary: 'Added to today\'s wait list' });
  return created(res, present(await row.reload({ include })), 'Added to the wait list');
});

// PATCH /api/waitlist/:id  { status: booked | left, appointmentId? }
exports.update = asyncHandler(async (req, res) => {
  const v = new Validator(req.body);
  v.oneOf('status', ['booked', 'left'], { label: 'Status' }).integer('appointmentId', { label: 'Appointment', required: false });
  const data = v.done();
  const row = await WaitlistEntry.findByPk(parseId(req.params.id, 'wait list ID'), { include });
  if (!row) throw new AppError(404, 'We could not find this wait list entry.', 'NOT_FOUND');
  if (row.status !== 'waiting') throw new AppError(409, 'This patient is no longer waiting.', 'INVALID_TRANSITION');
  await row.update({ status: data.status, appointmentId: data.appointmentId || null });
  return ok(res, present(row), data.status === 'booked' ? 'Marked as booked' : 'Removed from the wait list');
});
