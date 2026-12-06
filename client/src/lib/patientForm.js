// Quick checks in the browser so people see mistakes at once. The API checks everything again.

const ageOn = (birthDate, today = new Date()) => {
  const b = new Date(`${birthDate}T00:00:00`);
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age -= 1;
  return age;
};

/** The patient's own form (sign-up / complete-your-form). Returns { field: message }. */
export function checkPatientForm(form) {
  const errors = {};
  if (!form.name || form.name.trim().length < 2) errors.name = 'Enter your full name';
  if (!form.birthDate) errors.birthDate = 'Enter your birth date';
  else if (ageOn(form.birthDate) < 18) errors.birthDate = 'Accounts are for adults (18+). A parent can add a child from "My family" after signing up.';
  if (!/^[0-9+\-\s()]{7,20}$/.test((form.phone || '').trim())) errors.phone = 'Enter a valid mobile number';
  if (!form.privacyConsent) errors.privacyConsent = 'You must agree to the privacy notice to create an account';
  return errors;
}

export function checkPassword(password) {
  if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { password: 'Use at least 8 characters with a letter and a number' };
  }
  return {};
}
