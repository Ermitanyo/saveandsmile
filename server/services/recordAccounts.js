// The patient record is permanent: it holds the person's form, visits, no-shows and family links.
// A login (account) is only a way in. Logins get lost (forgotten password, deleted Gmail), and the
// person makes a new one. These clinic-side actions keep ONE record per person and move it to the
// login the person uses now. Rules are in duplicateRules.js (pure, tested); this file applies them.
//
// Every action runs in one transaction and is written to the audit log.
const { Op } = require('sequelize');
const {
  sequelize, User, PatientRecord, Guardianship, Appointment, WaitlistEntry, FamilyInvite,
} = require('../models');
const AppError = require('../utils/AppError');
const { audit } = require('./auditService');
const { mergePlan, mergeLinksPlan, transferLinksPlan } = require('./duplicateRules');

/** Applies a { move, drop, verify } link plan. `field` is the column that changes on moved links. */
async function applyLinkPlan(plan, field, value, transaction) {
  for (const v of plan.verify) {
    await Guardianship.update({ verifiedAt: v.verifiedAt, verifiedById: v.verifiedById }, { where: { id: v.id }, transaction });
  }
  if (plan.drop.length) await Guardianship.destroy({ where: { id: { [Op.in]: plan.drop } }, transaction });
  if (plan.move.length) await Guardianship.update({ [field]: value }, { where: { id: { [Op.in]: plan.move } }, transaction });
}

/**
 * The old login's family links (children, adults it books for) move to the new login, its open invite
 * codes are removed, and the old login is switched off. Returns the number of family links moved.
 */
async function retireAccount({ fromUserId, toUserId, newOwnRecordId, transaction }) {
  const [fromLinks, toLinks] = await Promise.all([fromUserId, toUserId].map(
    (id) => Guardianship.findAll({ where: { accountUserId: id }, transaction }),
  ));
  const plan = transferLinksPlan(fromLinks.map((l) => l.get({ plain: true })), toLinks.map((l) => l.get({ plain: true })), newOwnRecordId);
  await applyLinkPlan(plan, 'accountUserId', toUserId, transaction);
  await FamilyInvite.destroy({ where: { createdById: fromUserId, usedAt: null }, transaction });
  await User.update({ isActive: false }, { where: { id: fromUserId }, transaction });
  return plan.move.length + plan.verify.length;
}

/**
 * Merge record `removeId` into `keepId` (same person registered twice). Visits, wait list, family
 * links and the login move to the kept record; missing form answers are copied; `removeId` is deleted.
 * keepAccountId: required when both records have a login (the other login is retired).
 */
async function mergeRecords({ keepId, removeId, keepAccountId, actor, transaction }) {
  if (keepId === removeId) throw new AppError(400, 'Choose two different patient records.', 'VALIDATION_ERROR');
  // Lock both rows (lower id first, so two merges never wait on each other forever).
  const locked = {};
  for (const id of [Math.min(keepId, removeId), Math.max(keepId, removeId)]) {
    locked[id] = await PatientRecord.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
  }
  const keep = locked[keepId];
  const remove = locked[removeId];
  if (!keep || !remove) throw new AppError(404, 'We could not find one of these patients.', 'NOT_FOUND');

  const plan = mergePlan(keep.get({ plain: true }), remove.get({ plain: true }), { keepAccountId });
  if (!plan.ok) throw new AppError(409, plan.message, plan.code);

  // Family links on the two records: one per account, the verified one wins, no link to yourself.
  const [keepLinks, removeLinks] = await Promise.all([keepId, removeId].map(
    (id) => Guardianship.findAll({ where: { patientRecordId: id }, transaction }),
  ));
  const links = mergeLinksPlan(keepLinks.map((l) => l.get({ plain: true })), removeLinks.map((l) => l.get({ plain: true })), plan.ownerUserId);
  await applyLinkPlan(links, 'patientRecordId', keepId, transaction);

  // Visits and the wait list follow the person.
  const [moved] = await Appointment.update({ patientRecordId: keepId }, { where: { patientRecordId: removeId }, transaction });
  await WaitlistEntry.update({ patientRecordId: keepId }, { where: { patientRecordId: removeId }, transaction });
  await FamilyInvite.destroy({ where: { patientRecordId: removeId }, transaction });

  // A login is unique to one record: free both before giving the kept one its login.
  if (plan.changes.userId !== undefined || plan.retireUserId) {
    await remove.update({ userId: null }, { transaction });
    if (plan.retireUserId === keep.userId) await keep.update({ userId: null }, { transaction });
  }
  await remove.destroy({ transaction });
  // Staff merge only after checking the person's ID, so the kept record is now verified.
  await keep.update({ ...plan.changes, identityVerifiedAt: new Date(), identityVerifiedById: actor.id }, { transaction });

  let familyMoved = 0;
  if (plan.retireUserId) {
    familyMoved = await retireAccount({ fromUserId: plan.retireUserId, toUserId: plan.ownerUserId, newOwnRecordId: keepId, transaction });
  }
  const parts = [`${moved} visit${moved === 1 ? '' : 's'} moved`];
  if (plan.changes.userId) parts.push('online account linked');
  if (plan.retireUserId) parts.push(`old account #${plan.retireUserId} switched off, ${familyMoved} family link${familyMoved === 1 ? '' : 's'} moved`);
  await audit({
    actor, action: 'patient.merge', entity: 'PatientRecord', entityId: keepId,
    summary: `Merged duplicate record #${removeId} into this one (${parts.join(', ')})`, transaction,
  });
  return keep;
}

/**
 * The patient lost access to their account and made a new one (or never had one): give this record
 * the new login. If the new login already made its own record, the two records are merged. The old
 * login (if any) is switched off and the family it booked for moves to the new login.
 */
async function replaceAccount({ recordId, email, actor, transaction }) {
  const record = await PatientRecord.findByPk(recordId, { lock: transaction.LOCK.UPDATE, transaction });
  if (!record) throw new AppError(404, 'We could not find this patient.', 'NOT_FOUND');
  const account = await User.findOne({ where: { email: String(email).trim().toLowerCase() }, transaction });
  if (!account || account.role !== 'patient') {
    throw new AppError(404, 'No patient account uses this email. The patient must sign up first.', 'NOT_FOUND', { email: 'No account with this email' });
  }
  if (!account.isActive) throw new AppError(409, 'This account is switched off. Ask the patient to sign up with another email.', 'ACCOUNT_DISABLED', { email: 'Account switched off' });
  if (record.userId === account.id) throw new AppError(409, 'This record already uses this account.', 'ALREADY_LINKED', { email: 'Already linked' });

  // The new login already filled in its own record: same person, so merge into this record.
  const ownRecord = await PatientRecord.findOne({ where: { userId: account.id }, transaction });
  if (ownRecord) {
    return mergeRecords({ keepId: record.id, removeId: ownRecord.id, keepAccountId: account.id, actor, transaction });
  }

  const oldUserId = record.userId;
  // The new login cannot also be linked to this record as a relative.
  await Guardianship.destroy({ where: { accountUserId: account.id, patientRecordId: record.id }, transaction });
  // Done at the desk after checking the patient's ID: the record is verified too.
  await record.update({ userId: account.id, email: account.email, identityVerifiedAt: new Date(), identityVerifiedById: actor.id }, { transaction });
  let familyMoved = 0;
  if (oldUserId) familyMoved = await retireAccount({ fromUserId: oldUserId, toUserId: account.id, newOwnRecordId: record.id, transaction });
  await audit({
    actor, action: 'patient.account_replace', entity: 'PatientRecord', entityId: record.id,
    summary: oldUserId
      ? `Moved to a new online account (old account #${oldUserId} switched off, ${familyMoved} family link${familyMoved === 1 ? '' : 's'} moved)`
      : 'Linked to the patient\'s online account (identity checked at the front desk)',
    transaction,
  });
  return record;
}

module.exports = { mergeRecords, replaceAccount, retireAccount };
