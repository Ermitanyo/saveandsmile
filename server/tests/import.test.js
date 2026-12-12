// Importing old patient records from a spreadsheet (services/importRules.js). Offline: `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const {
  parseCsv, mapHeaders, parseBirthDate, parseSex, tidyName, planImport, fillChanges, templateCsv,
} = require('../services/importRules');

const today = '2026-12-08';

test('CSV: quotes, commas and line breaks inside cells, BOM, Excel semicolons', () => {
  assert.deepStrictEqual(parseCsv('﻿Name,Address\r\n"Cruz, Juan","Talisay\nCebu"\r\n'), [['Name', 'Address'], ['Cruz, Juan', 'Talisay\nCebu']]);
  assert.deepStrictEqual(parseCsv('Name;Birthday\nAna;01/02/1990\n\n'), [['Name', 'Birthday'], ['Ana', '01/02/1990']]);
  assert.deepStrictEqual(parseCsv('a,b\n"say ""hi""",2'), [['a', 'b'], ['say "hi"', '2']]);
});

test('headings: common names are recognised, unknown ones are reported, a name column is required', () => {
  const h = mapHeaders(['Chart No.', 'SURNAME', 'First Name', 'Birthday', 'Cellphone #', 'Favourite colour']);
  assert.deepStrictEqual(h.columns, ['legacyNo', 'lastName', 'firstName', 'birthDate', 'phone', null]);
  assert.deepStrictEqual(h.unknown, ['Favourite colour']);
  assert.strictEqual(mapHeaders(['No', 'Address']).problems.length, 1); // no name column; "No" is not a chart number
  assert.ok(mapHeaders(['Name']).warnings[0].includes('birth date'));
});

test('birth dates: month first (Philippines), day first when over 12, words, Excel numbers; bad ones refused', () => {
  assert.strictEqual(parseBirthDate('03/05/1990', today).value, '1990-03-05');
  assert.strictEqual(parseBirthDate('25/03/1990', today).value, '1990-03-25');
  assert.strictEqual(parseBirthDate('1990-03-05', today).value, '1990-03-05');
  assert.strictEqual(parseBirthDate('March 5, 1990', today).value, '1990-03-05');
  assert.strictEqual(parseBirthDate('5 Mar 1990', today).value, '1990-03-05');
  assert.strictEqual(parseBirthDate('32937', today).value, '1990-03-05'); // Excel date number for 5 March 1990
  assert.ok(parseBirthDate('02/30/1990', today).error); // not a real date
  assert.ok(parseBirthDate('03/05/90', today).error); // 2-digit year
  assert.ok(parseBirthDate('01/01/2030', today).error); // future
  assert.ok(parseBirthDate('1990', today).warning); // only a year: imported without a birth date
  assert.strictEqual(parseBirthDate('', today).value, null);
});

test('sex and names are tidied', () => {
  assert.strictEqual(parseSex('M').value, 'male');
  assert.strictEqual(parseSex('babae').value, 'female');
  assert.ok(parseSex('x?').warning);
  assert.strictEqual(tidyName('DELA CRUZ, JUAN P.'), 'Juan P. Dela Cruz');
  assert.strictEqual(tidyName('  Maria   de la Paz '), 'Maria de la Paz'); // mixed case kept
});

test('plan: new, already on file, imported before, in-file duplicate, possible duplicate, errors', () => {
  const existing = [
    { id: 1, fullName: 'Ana Lim', birthDate: '1995-09-09', phone: '09170001111', userId: null, legacyNo: null, identityVerifiedAt: new Date() },
    { id: 2, fullName: 'Pedro Reyes', birthDate: '1960-01-01', phone: null, userId: null, legacyNo: 'A-0007', identityVerifiedAt: new Date() },
    { id: 3, fullName: 'Rosa Tan', birthDate: '1970-07-07', phone: null, userId: 50, legacyNo: null, identityVerifiedAt: null }, // online, unverified
    { id: 4, fullName: 'Lito Go', birthDate: null, phone: '09175550000', userId: null, legacyNo: null, identityVerifiedAt: null },
  ];
  const csv = [
    'Chart No,Last name,First name,Middle name,Birth date,Sex,Mobile',
    'A-0001,Dela Cruz,Juan,P,03/25/1985,M,0917 123 4567', // 2 new
    'A-0002,Lim,Ana,,09/09/1995,F,', // 3 exists (Ana Lim)
    'A-0007,Reyes,Pedro,,01/01/1960,M,', // 4 imported before
    'A-0001,DELA CRUZ,JUAN,,03/25/1985,M,', // 5 same as row 2
    'A-0003,Tan,Rosa,,07/07/1970,F,', // 6 online account not verified -> separate, review
    'A-0004,Go,Lito,,02/02/1980,M,09175550000', // 7 same name + phone, other record has no birth date
    'A-0005,,,,01/01/1990,F,', // 8 no name -> error
    'A-0006,Sy,Mia,,13/13/1990,F,', // 9 impossible date -> error
  ].join('\n');
  const plan = planImport({ text: csv, existing, today });
  assert.strictEqual(plan.ok, true);
  const actions = plan.rows.map((r) => [r.row, r.action, r.matchId || null]);
  assert.deepStrictEqual(actions, [
    [2, 'new', null], [3, 'exists', 1], [4, 'already_imported', 2], [5, 'duplicate_in_file', null],
    [6, 'possible_duplicate', 3], [7, 'possible_duplicate', 4], [8, 'error', null], [9, 'error', null],
  ]);
  assert.strictEqual(plan.rows[0].data.fullName, 'Juan P Dela Cruz');
  assert.deepStrictEqual(plan.summary, { new: 1, exists: 1, already_imported: 1, duplicate_in_file: 1, possible_duplicate: 2, error: 2 });
});

test('plan: empty file, missing name column, too many rows', () => {
  assert.strictEqual(planImport({ text: 'Name\n', existing: [], today }).ok, false);
  assert.strictEqual(planImport({ text: 'Address\nTalisay', existing: [], today }).ok, false);
  const big = `Name\n${Array.from({ length: 3001 }, (_, i) => `P${i}`).join('\n')}`;
  assert.ok(planImport({ text: big, existing: [], today }).problems[0].includes('3001'));
});

test('filling in a record already on file only touches its empty fields', () => {
  const record = { phone: '0917', address: '', allergyDrug: null, legacyNo: null };
  assert.deepStrictEqual(fillChanges(record, { phone: '0999', address: 'Cebu', allergyDrug: 'Penicillin', legacyNo: 'A-1' }),
    { address: 'Cebu', allergyDrug: 'Penicillin', legacyNo: 'A-1' });
});

test('the downloadable template is itself a valid import file', () => {
  const plan = planImport({ text: templateCsv(), existing: [], today });
  assert.strictEqual(plan.ok, true);
  assert.strictEqual(plan.rows[0].action, 'new');
  assert.strictEqual(plan.rows[0].birthDate, '1985-03-25');
});

test('import: mobile numbers become 09XXXXXXXXX; landlines are dropped', () => {
  const { toMobile } = require('../services/importRules');
  assert.strictEqual(toMobile('+63 945 278 4568'), '09452784568');
  assert.strictEqual(toMobile('0917-123-4567'), '09171234567');
  assert.strictEqual(toMobile('9171234567'), '09171234567');
  assert.strictEqual(toMobile('(034) 433-1234'), null);
});
