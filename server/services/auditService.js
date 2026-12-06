const { AuditLog } = require('../models');

// Writes one audit entry. Keep `summary` short and free of medical details, passwords and tokens.
// `before` (previous values) is only used for clinical notes, which only doctors can read.
async function audit({ actor, action, entity, entityId = null, summary = null, before = null, transaction }) {
  return AuditLog.create(
    { actorId: actor ? actor.id : null, action, entity, entityId, summary: summary ? String(summary).slice(0, 500) : null, before },
    transaction ? { transaction } : {}
  );
}

module.exports = { audit };
