// Importing old patient records (paper charts typed into Excel and saved as CSV, or another
// system's export). Two steps: preview (nothing is saved) and import (all rows in one transaction).
// The rules for every row are in services/importRules.js.
const { sequelize, PatientRecord } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/respond');
const { manilaDate } = require('../utils/time');
const { audit } = require('../services/auditService');
const { planImport, fillChanges, templateCsv } = require('../services/importRules');

const EXISTING_FIELDS = ['id', 'fullName', 'birthDate', 'phone', 'guardianPhone', 'userId', 'legacyNo', 'identityVerifiedAt'];
const EXISTING_MODES = ['fill', 'skip'];

function csvFrom(req) {
  const text = typeof req.body === 'string' ? req.body : '';
  if (!text.trim()) throw new AppError(400, 'Please choose a CSV file (in Excel: File > Save As > CSV UTF-8).', 'VALIDATION_ERROR');
  return text;
}

// What the browser shows: no full form data, just enough to check each row.
const shapeRow = (r) => ({
  row: r.row, name: r.name, birthDate: r.birthDate, legacyNo: r.data.legacyNo || null, phone: r.data.phone || null,
  action: r.action, matchId: r.matchId || null, matchName: r.matchName || null, messages: r.messages,
});

async function plan(text, transaction) {
  const existing = await PatientRecord.findAll({ attributes: EXISTING_FIELDS, raw: true, transaction });
  const result = planImport({ text, existing, today: manilaDate(new Date()) });
  if (!result.ok) throw new AppError(400, result.problems.join(' '), 'IMPORT_INVALID', { unknownColumns: result.unknownColumns || [] });
  return result;
}

// GET /api/patients/import/template -> a CSV with the recognised headings and one example row
exports.template = (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="saveandsmile-patient-import-template.csv"');
  res.send(`﻿${templateCsv()}`);
};

// POST /api/patients/import/preview  (body: the CSV text) -> what would happen to each row. Saves nothing.
exports.preview = asyncHandler(async (req, res) => {
  const result = await plan(csvFrom(req));
  return ok(res, {
    summary: result.summary, warnings: result.warnings, unknownColumns: result.unknownColumns, rows: result.rows.map(shapeRow),
  });
});

// POST /api/patients/import?existing=fill|skip  (body: the CSV text)
// Runs the same plan again inside one transaction (the database may have changed since the preview).
exports.run = asyncHandler(async (req, res) => {
  const text = csvFrom(req);
  const mode = EXISTING_MODES.includes(req.query.existing) ? req.query.existing : 'fill';
  const now = new Date();
  const outcome = await sequelize.transaction(async (transaction) => {
    // One import at a time, so two uploads of the same file cannot both create the same people.
    await sequelize.query('SELECT pg_advisory_xact_lock(780412)', { transaction });
    const result = await plan(text, transaction);
    const toCreate = result.rows.filter((r) => r.action === 'new' || r.action === 'possible_duplicate');
    const created = await PatientRecord.bulkCreate(toCreate.map((r) => ({
      ...r.data,
      medicalHistory: [], dentalHistory: [],
      createdById: req.user.id, importedAt: now,
      // From the clinic's own files: no need to ask these patients for an ID again.
      identityVerifiedAt: now, identityVerifiedById: req.user.id,
    })), { transaction, returning: true });
    created.forEach((rec, i) => { toCreate[i].createdId = rec.id; });

    let filled = 0;
    if (mode === 'fill') {
      const targets = result.rows.filter((r) => (r.action === 'exists' || r.action === 'already_imported') && r.matchId);
      for (const r of targets) {
        const record = await PatientRecord.findByPk(r.matchId, { transaction });
        const changes = record ? fillChanges(record, r.data) : {};
        if (Object.keys(changes).length) {
          await record.update(changes, { transaction });
          r.filledFields = Object.keys(changes);
          filled += 1;
        }
      }
    }
    const s = result.summary;
    await audit({
      actor: req.user, action: 'patient.import', entity: 'PatientRecord', entityId: null,
      summary: `Imported ${created.length} patient record(s) (${s.possible_duplicate || 0} to review as possible duplicates); `
        + `${filled} existing record(s) filled in; skipped: ${s.duplicate_in_file || 0} repeated in file, ${s.error || 0} with errors`,
      transaction,
    });
    return { result, createdCount: created.length, filled };
  });
  return ok(res, {
    created: outcome.createdCount, filled: outcome.filled, summary: outcome.result.summary, mode,
    rows: outcome.result.rows.map((r) => ({ ...shapeRow(r), createdId: r.createdId || null, filledFields: r.filledFields || [] })),
  }, `${outcome.createdCount} patient record(s) imported${outcome.filled ? `, ${outcome.filled} updated` : ''}`);
});
