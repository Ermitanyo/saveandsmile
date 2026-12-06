// Check-in QR codes. Pure functions, tested in tests/checkin.test.js.
//
// The QR holds "SS1.<appointment id>.<signature>". The signature is an HMAC of the id made with
// the server's secret (JWT_SECRET), so a code cannot be forged or changed to another appointment's
// id. It reveals nothing private: just a number and the signature.
const crypto = require('crypto');

const sign = (id, secret) => crypto.createHmac('sha256', String(secret)).update(`checkin:${id}`).digest('base64url').slice(0, 22);

function makeCheckinCode(appointmentId, secret) {
  return `SS1.${appointmentId}.${sign(appointmentId, secret)}`;
}

/** Returns the appointment id, or null for anything that is not a valid code from this server. */
function readCheckinCode(code, secret) {
  const m = /^SS1\.(\d{1,10})\.([A-Za-z0-9_-]{22})$/.exec(String(code || '').trim());
  if (!m || !secret) return null;
  const id = Number(m[1]);
  const expected = Buffer.from(sign(id, secret));
  const given = Buffer.from(m[2]);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given) ? id : null;
}

module.exports = { makeCheckinCode, readCheckinCode };
