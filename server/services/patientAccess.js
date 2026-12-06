// Which patient records a patient / guardian account may see and book for.
const { PatientRecord, Guardianship } = require('../models');
const AppError = require('../utils/AppError');
const { isClinicRole } = require('./permissions');

/**
 * Records this account can open: its own record plus records it is linked to as a guardian.
 * Returns [{ record, relation: 'self' | 'guardian', guardianship }]
 */
async function accessibleRecords(user, { transaction } = {}) {
  const opts = transaction ? { transaction } : {};
  const [own, links] = await Promise.all([
    PatientRecord.findOne({ where: { userId: user.id }, ...opts }),
    Guardianship.findAll({
      where: { accountUserId: user.id, active: true },
      include: [{ model: PatientRecord, as: 'patientRecord' }],
      order: [['id', 'ASC']],
      ...opts,
    }),
  ]);
  const out = [];
  if (own) out.push({ record: own, relation: 'self', guardianship: null });
  links.forEach((g) => { if (g.patientRecord) out.push({ record: g.patientRecord, relation: 'guardian', guardianship: g }); });
  return out;
}

async function accessibleRecordIds(user, opts) {
  return (await accessibleRecords(user, opts)).map((x) => x.record.id);
}

// One record the viewer may open. Clinic users may open any record.
async function loadRecordFor(user, recordId, { transaction } = {}) {
  if (isClinicRole(user)) {
    const record = await PatientRecord.findByPk(recordId, { transaction });
    if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
    return { record, relation: 'clinic', guardianship: null };
  }
  const found = (await accessibleRecords(user, { transaction })).find((x) => x.record.id === recordId);
  if (!found) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
  return found;
}

module.exports = { accessibleRecords, accessibleRecordIds, loadRecordFor };
