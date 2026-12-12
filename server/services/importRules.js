// Importing old patient records (paper charts typed into Excel, or another system's export).
// Pure rules, no database: tested in tests/import.test.js.
//
// Staff save the spreadsheet as CSV and upload it. The server first PREVIEWS every row and says what
// it will do, then IMPORTS on confirmation (the same rules run again inside one transaction):
//   new                 -> a new patient record (verified: it comes from the clinic's own files)
//   exists              -> the person is already on file: fill in their empty fields, or skip
//   already_imported    -> same chart number as a record imported before (re-uploading a file is safe)
//   possible_duplicate  -> created, and listed under Patients > Possible duplicates for review
//   duplicate_in_file   -> the same person appears earlier in this file: skipped
//   error               -> cannot be imported (for example no name, or an impossible birth date)
const { namesMatch, duplicateReason } = require('./duplicateRules');

const MAX_ROWS = 3000;

// Column headings people actually use, mapped to our fields. Compared without case, spaces or punctuation.
const HEADER_ALIASES = {
  legacyNo: ['chartno', 'chartnumber', 'chart', 'fileno', 'filenumber', 'patientno', 'patientnumber', 'patientid', 'recordno', 'recordnumber'], // not "No" or "ID": those are usually row numbers
  fullName: ['fullname', 'name', 'patientname', 'patient', 'completename'],
  lastName: ['lastname', 'surname', 'familyname', 'apelyido'],
  firstName: ['firstname', 'givenname', 'pangalan'],
  middleName: ['middlename', 'middleinitial', 'mi'],
  birthDate: ['birthdate', 'birthday', 'dateofbirth', 'dob', 'bday', 'kaarawan'],
  sex: ['sex', 'gender', 'kasarian'],
  phone: ['phone', 'mobile', 'mobileno', 'mobilenumber', 'cellphone', 'cellphoneno', 'cp', 'cpno', 'contact', 'contactno', 'contactnumber', 'phonenumber'],
  email: ['email', 'emailaddress'],
  address: ['address', 'homeaddress', 'tirahan'],
  civilStatus: ['civilstatus', 'status', 'maritalstatus'],
  occupation: ['occupation', 'work', 'trabaho'],
  guardianName: ['guardian', 'guardianname', 'parent', 'parentname', 'parentguardian', 'mother', 'father'],
  guardianRelationship: ['guardianrelationship', 'relationship', 'relation'],
  guardianPhone: ['guardianphone', 'guardiancontact', 'guardiannumber', 'parentphone', 'parentcontact', 'parentnumber'],
  emergencyContactName: ['emergencycontact', 'emergencycontactname', 'incaseofemergency', 'emergencyname'],
  emergencyContactPhone: ['emergencycontactphone', 'emergencycontactnumber', 'emergencyphone', 'emergencynumber'],
  allergyDrug: ['drugallergy', 'drugallergies', 'medicineallergy', 'allergy', 'allergies'],
  allergyFood: ['foodallergy', 'foodallergies'],
  medications: ['medications', 'medication', 'medicine', 'medicines', 'maintenance', 'maintenancemeds'],
  medicalOther: ['medicalhistory', 'medicalconditions', 'conditions', 'remarks', 'notes', 'note', 'medicalnotes'],
  lastDentalVisit: ['lastvisit', 'lastdentalvisit', 'lastvisitdate', 'datelastvisit'],
};
const ALIAS_TO_FIELD = new Map();
Object.entries(HEADER_ALIASES).forEach(([field, aliases]) => aliases.forEach((a) => ALIAS_TO_FIELD.set(a, field)));
const normHeader = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// The template staff download (same headings the import recognises first).
const TEMPLATE_HEADERS = [
  'Chart No', 'Last name', 'First name', 'Middle name', 'Birth date', 'Sex', 'Mobile', 'Email', 'Address',
  'Guardian name', 'Guardian relationship', 'Guardian mobile', 'Emergency contact', 'Emergency contact number',
  'Drug allergy', 'Food allergy', 'Medications', 'Medical notes', 'Last visit',
];
const TEMPLATE_EXAMPLE = [
  'A-0001', 'Dela Cruz', 'Juan', 'Perez', '03/25/1985', 'M', '0917 123 4567', '', 'Talisay City, Cebu',
  '', '', '', 'Maria Dela Cruz', '0918 765 4321', 'None', 'None', 'None', 'Hypertension', '2024',
];

const LENGTH_LIMITS = {
  legacyNo: 40, fullName: 120, phone: 30, email: 255, address: 255, civilStatus: 30, occupation: 120,
  guardianName: 120, guardianRelationship: 60, guardianPhone: 30, emergencyContactName: 120, emergencyContactPhone: 30,
  allergyDrug: 255, allergyFood: 255, medications: 255, medicalOther: 255, lastDentalVisit: 120,
};

/**
 * CSV text -> rows of cells. Handles quotes ("a, b" and ""), line breaks inside quotes, a UTF-8 BOM,
 * Windows line endings, and the separator Excel used (comma, semicolon or tab).
 */
function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] || '';
  const count = (ch) => firstLine.split(ch).length - 1;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/** Header row -> { columns: field per column (or null), unknown: headings not used, problems } */
function mapHeaders(headerRow) {
  const used = new Set();
  const unknown = [];
  const columns = headerRow.map((h) => {
    const field = ALIAS_TO_FIELD.get(normHeader(h));
    if (!field || used.has(field)) { if (String(h).trim()) unknown.push(String(h).trim()); return null; }
    used.add(field);
    return field;
  });
  const problems = [];
  if (!used.has('fullName') && !(used.has('lastName') && used.has('firstName'))) {
    problems.push('The file needs a "Name" column, or "Last name" and "First name" columns.');
  }
  const warnings = [];
  if (!used.has('birthDate')) warnings.push('There is no birth date column. Without birth dates, people already on file are harder to recognise.');
  return { columns, unknown, problems, warnings, used: [...used] };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
function validDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * A birth date as typed in a spreadsheet -> { value: 'YYYY-MM-DD' } or { error }.
 * Philippine forms write month first (03/05/1990 = March 5); if the first number is over 12 it must
 * be the day (25/03/1990). Excel date numbers (e.g. 32954) are understood too.
 */
function parseBirthDate(input, today) {
  const s = String(input || '').trim();
  if (!s) return { value: null };
  let y; let m; let d;
  let match;
  if (/^\d{4}$/.test(s)) return { warning: `Only the year (${s}) was given, birth date left empty` };
  if (/^\d{5}$/.test(s)) {
    // Excel serial day number (days since 1899-12-30)
    const dt = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    [y, m, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
  } else if ((match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    if (match[3].length !== 4) return { error: `"${s}": please write the year with 4 digits` };
    const a = Number(match[1]); const b = Number(match[2]);
    y = Number(match[3]);
    if (a > 12) { d = a; m = b; } else { m = a; d = b; }
  } else if ((match = s.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i)) || (match = s.match(/^(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/i))) {
    const word = /^\d/.test(match[1]) ? match[2] : match[1];
    const day = /^\d/.test(match[1]) ? match[1] : match[2];
    const mi = MONTHS.indexOf(word.slice(0, 3).toLowerCase());
    if (mi < 0) return { error: `"${s}" is not a date we understand` };
    [y, m, d] = [Number(match[3]), mi + 1, Number(day)];
  } else {
    return { error: `"${s}" is not a date we understand (use MM/DD/YYYY)` };
  }
  if (!validDate(y, m, d)) return { error: `"${s}" is not a real date` };
  const value = `${y}-${pad(m)}-${pad(d)}`;
  if (value > today) return { error: `Birth date ${s} is in the future` };
  if (y < 1900) return { error: `Birth date ${s} is too long ago` };
  return { value };
}

function parseSex(input) {
  const s = String(input || '').trim().toLowerCase();
  if (!s) return { value: null };
  if (['m', 'male', 'lalaki', 'boy', 'man'].includes(s)) return { value: 'male' };
  if (['f', 'female', 'babae', 'girl', 'woman'].includes(s)) return { value: 'female' };
  if (['o', 'other'].includes(s)) return { value: 'other' };
  return { warning: `Sex "${input}" not recognised, left empty` };
}

/** "DELA CRUZ, JUAN P." -> "Juan P. Dela Cruz"; mixed-case names are kept as typed. */
function tidyName(input) {
  let s = String(input || '').trim().replace(/\s+/g, ' ');
  if (s.includes(',')) {
    const [last, ...rest] = s.split(',');
    s = `${rest.join(' ').trim()} ${last.trim()}`.trim();
  }
  if (s && s === s.toUpperCase()) {
    s = s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (all, pre, ch) => pre + ch.toUpperCase());
  }
  return s;
}

/** One spreadsheet row -> { data, errors, warnings } */
function normalizeRow(cells, columns, today) {
  const raw = {};
  columns.forEach((field, i) => { if (field) raw[field] = String(cells[i] === undefined ? '' : cells[i]).trim(); });
  const errors = [];
  const warnings = [];
  const data = {};

  const name = raw.fullName || [raw.firstName, raw.middleName, raw.lastName].filter(Boolean).join(' ');
  data.fullName = tidyName(name);
  if (data.fullName.length < 2) errors.push('No name');

  const bd = parseBirthDate(raw.birthDate, today);
  if (bd.error) errors.push(bd.error);
  if (bd.warning) warnings.push(bd.warning);
  data.birthDate = bd.value || null;
  if (!bd.error && !bd.warning && !data.birthDate) warnings.push('No birth date');

  const sex = parseSex(raw.sex);
  data.sex = sex.value || null;
  if (sex.warning) warnings.push(sex.warning);

  ['legacyNo', 'phone', 'email', 'address', 'civilStatus', 'occupation', 'guardianName', 'guardianRelationship', 'guardianPhone',
    'emergencyContactName', 'emergencyContactPhone', 'allergyDrug', 'allergyFood', 'medications', 'medicalOther', 'lastDentalVisit']
    .forEach((field) => {
      let v = raw[field] ? raw[field].replace(/\s+/g, ' ') : '';
      if (!v) return;
      if (v.length > LENGTH_LIMITS[field]) { v = v.slice(0, LENGTH_LIMITS[field]); warnings.push(`${field} was cut to ${LENGTH_LIMITS[field]} characters`); }
      data[field] = v;
    });
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { warnings.push(`Email "${data.email}" is not valid, left empty`); delete data.email; }
  if (data.email) data.email = data.email.toLowerCase();
  // Mobile numbers are stored as 09XXXXXXXXX (+63 917..., 63917... and 917... are converted).
  ['phone', 'guardianPhone', 'emergencyContactPhone'].forEach((field) => {
    if (!data[field]) return;
    const mobile = toMobile(data[field]);
    if (mobile) data[field] = mobile;
    else { warnings.push(`${PHONE_LABELS[field]} "${data[field]}" is not an 11-digit mobile number (09...), left empty`); delete data[field]; }
  });
  return { data, errors, warnings };
}

const PHONE_LABELS = { phone: 'Mobile', guardianPhone: 'Guardian mobile', emergencyContactPhone: 'Emergency contact number' };

/** "+63 917 123 4567", "0917-123-4567", "9171234567" -> "09171234567"; anything else -> null. */
function toMobile(raw) {
  const d = String(raw).replace(/\D/g, '');
  if (/^09\d{9}$/.test(d)) return d;
  if (/^639\d{9}$/.test(d)) return `0${d.slice(2)}`;
  if (/^9\d{9}$/.test(d)) return `0${d}`;
  return null;
}

const sameLegacy = (a, b) => Boolean(a && b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase());

/**
 * The whole plan for a file.
 *   existing: [{ id, fullName, birthDate, phone, guardianPhone, userId, legacyNo, identityVerifiedAt }] (records on file)
 * Returns { ok, problems, warnings, unknownColumns, rows: [{ row, name, birthDate, action, matchId, matchName, messages, data }], summary }
 */
function planImport({ text, existing, today }) {
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, problems: ['The file is empty, or has only a heading row.'], rows: [], summary: {} };
  if (table.length - 1 > MAX_ROWS) return { ok: false, problems: [`The file has ${table.length - 1} rows. Please split it into files of at most ${MAX_ROWS} rows.`], rows: [], summary: {} };
  const header = mapHeaders(table[0]);
  if (header.problems.length) return { ok: false, problems: header.problems, unknownColumns: header.unknown, rows: [], summary: {} };

  const seen = []; // valid rows of this file so far: { id: 'row-N', fullName, birthDate, phone, row }
  const rows = table.slice(1).map((cells, i) => {
    const rowNumber = i + 2; // spreadsheet row number (row 1 is the heading)
    const { data, errors, warnings } = normalizeRow(cells, header.columns, today);
    const out = { row: rowNumber, name: data.fullName, birthDate: data.birthDate, messages: [...errors, ...warnings], data };
    if (errors.length) return { ...out, action: 'error' };

    // Same person earlier in this file
    const twin = seen.find((s) => (data.legacyNo && sameLegacy(s.legacyNo, data.legacyNo))
      || (data.birthDate && s.birthDate === data.birthDate && namesMatch(s.fullName, data.fullName)));
    if (twin) return { ...out, action: 'duplicate_in_file', messages: [...out.messages, `Same person as row ${twin.row}`] };
    seen.push({ ...data, row: rowNumber });

    // Imported before (same chart number)
    const byLegacy = data.legacyNo ? existing.find((e) => sameLegacy(e.legacyNo, data.legacyNo)) : null;
    if (byLegacy) return { ...out, action: 'already_imported', matchId: byLegacy.id, matchName: byLegacy.fullName };

    // Already on file: same birth date and a matching name (one clear match only)
    const exact = data.birthDate ? existing.filter((e) => e.birthDate === data.birthDate && namesMatch(e.fullName, data.fullName)) : [];
    if (exact.length === 1 && exact[0].userId && !exact[0].identityVerifiedAt) {
      // An online account the clinic has not verified yet: never copy old chart details into it
      // (someone could have signed up with another person's name and birthday). Staff merge after an ID check.
      return {
        ...out, action: 'possible_duplicate', matchId: exact[0].id, matchName: exact[0].fullName,
        messages: [...out.messages, `Matches the online account of ${exact[0].fullName} (#${exact[0].id}), not yet verified: created separately; merge after checking their ID`],
      };
    }
    if (exact.length === 1) return { ...out, action: 'exists', matchId: exact[0].id, matchName: exact[0].fullName };
    if (exact.length > 1) {
      return { ...out, action: 'possible_duplicate', messages: [...out.messages, `Matches ${exact.length} records already on file; created and listed under Possible duplicates`] };
    }
    // Close but not certain (phone + similar name, missing or close birth date)
    const near = existing.find((e) => duplicateReason({ ...data, id: 0, userId: null }, e));
    if (near) {
      return { ...out, action: 'possible_duplicate', matchId: near.id, matchName: near.fullName, messages: [...out.messages, `May be ${near.fullName} (#${near.id}); created and listed under Possible duplicates`] };
    }
    return { ...out, action: 'new' };
  });

  const summary = rows.reduce((acc, r) => ({ ...acc, [r.action]: (acc[r.action] || 0) + 1 }), {});
  return { ok: true, problems: [], warnings: header.warnings, unknownColumns: header.unknown, rows, summary };
}

// Fields an "exists" row may fill in on the record already on file (only where that record is empty).
const FILLABLE = ['sex', 'phone', 'email', 'address', 'civilStatus', 'occupation', 'guardianName', 'guardianRelationship', 'guardianPhone',
  'emergencyContactName', 'emergencyContactPhone', 'allergyDrug', 'allergyFood', 'medications', 'medicalOther', 'lastDentalVisit', 'legacyNo'];

/** What filling in an existing record changes: only its empty fields. */
function fillChanges(record, data) {
  const empty = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
  const changes = {};
  FILLABLE.forEach((f) => { if (!empty(data[f]) && empty(record[f])) changes[f] = data[f]; });
  return changes;
}

/** A CSV file with the template headings and one example row. */
function templateCsv() {
  const line = (cells) => cells.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',');
  return `${line(TEMPLATE_HEADERS)}\r\n${line(TEMPLATE_EXAMPLE)}\r\n`;
}

module.exports = {
  toMobile,
  MAX_ROWS, parseCsv, mapHeaders, parseBirthDate, parseSex, tidyName, normalizeRow, planImport, fillChanges, templateCsv,
};
