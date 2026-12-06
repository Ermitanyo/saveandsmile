// Check-in QR codes (services/checkinCode.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const { makeCheckinCode, readCheckinCode } = require('../services/checkinCode');

const secret = 'test-secret-that-is-long-enough-1234567890';

test('a code made by the server reads back to its appointment', () => {
  const code = makeCheckinCode(42, secret);
  assert.match(code, /^SS1\.42\./);
  assert.strictEqual(readCheckinCode(code, secret), 42);
  assert.strictEqual(readCheckinCode(`  ${code}\n`, secret), 42); // scanners may add spaces
});

test('forged, edited or foreign codes are rejected', () => {
  const code = makeCheckinCode(42, secret);
  assert.strictEqual(readCheckinCode(code.replace('SS1.42.', 'SS1.43.'), secret), null); // other appointment
  assert.strictEqual(readCheckinCode(code, 'another-secret-another-secret-123456'), null); // other server
  const tampered = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  assert.strictEqual(readCheckinCode(tampered, secret), null); // signature changed
  assert.strictEqual(readCheckinCode('https://example.com', secret), null);
  assert.strictEqual(readCheckinCode('', secret), null);
  assert.strictEqual(readCheckinCode(code, ''), null);
});
