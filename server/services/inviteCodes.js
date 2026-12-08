// Family invite codes (no database). Tested in tests/duplicates.test.js.
// 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L), shown as "ABCD-EFGH".
// 31^8 is about 850 billion codes, they expire after 7 days, work once, and redeeming is rate limited.
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 8;
const INVITE_DAYS = 7;

function newInviteCode() {
  let code = '';
  for (let i = 0; i < LENGTH; i += 1) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** "abcd efgh", "ABCD-EFGH" -> "ABCDEFGH", or null if it cannot be a code. */
function normalizeCode(input) {
  const code = String(input || '').toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== LENGTH || [...code].some((c) => !ALPHABET.includes(c))) return null;
  return code;
}

/** Only this hash is stored, so a database leak does not reveal usable codes. */
function hashCode(input) {
  const code = normalizeCode(input);
  return code ? crypto.createHash('sha256').update(code).digest('hex') : null;
}

const inviteExpiry = (now = new Date()) => new Date(now.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000);

/** Can this invite still be used? */
function inviteUsable(invite, now = new Date()) {
  return Boolean(invite && !invite.usedAt && new Date(invite.expiresAt) > now);
}

module.exports = { INVITE_DAYS, newInviteCode, normalizeCode, hashCode, inviteExpiry, inviteUsable };
