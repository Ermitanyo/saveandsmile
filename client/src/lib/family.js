// Family relationships and care needs. Kept in step with server/services/guardianRules.js.

// Your relationship TO THE CHILD. Relatives who are not the parent or legal guardian bring a
// signed authorization letter from a parent on the first visit.
export const CHILD_RELATIONSHIPS = [
  ['mother', 'Mother'], ['father', 'Father'], ['legal guardian', 'Legal guardian (with papers)'],
  ['grandparent', 'Grandparent (needs a parent’s letter)'], ['sibling', 'Older brother or sister, 18+ (needs a parent’s letter)'],
  ['other relative', 'Other relative (needs a parent’s letter)'],
];

// Your relationship TO AN ADULT you book for.
export const ADULT_RELATIONSHIPS = [
  ['son or daughter', 'Son or daughter'], ['spouse', 'Husband or wife'], ['sibling', 'Brother or sister'],
  ['grandchild', 'Grandchild'], ['mother', 'Mother'], ['father', 'Father'],
  ['legal guardian', 'Legal guardian (with papers)'], ['caregiver', 'Caregiver'], ['other relative', 'Other relative'],
];

export const CARE_NEEDS = [
  ['elderly', 'Elderly (senior citizen)'], ['disability', 'Has a disability (PWD)'], ['other', 'Other reason (for example an illness)'],
];

export const careNeedLabel = (value) => (CARE_NEEDS.find(([v]) => v === value) || [null, ''])[1];
export const relationshipLabel = (value) => {
  const found = [...CHILD_RELATIONSHIPS, ...ADULT_RELATIONSHIPS].find(([v]) => v === value);
  return found ? found[1].replace(/ \(.*\)$/, '') : value;
};

/** Is someone born on this date (YYYY-MM-DD) under 18 today? Empty date -> null (unknown). */
export function isMinorOn(birthDate, today) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return age < 18;
}
