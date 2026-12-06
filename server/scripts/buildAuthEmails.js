// Writes the Supabase Auth email templates (sign-up confirmation, password reset, ...) in the same
// design as the clinic's appointment emails. Run:  npm run emails:auth
// Then paste each file into Supabase: Authentication -> Emails -> Templates (see the README there).
const fs = require('fs');
const path = require('path');
const { emailLayout, CLINIC } = require('../services/emailTemplates');

const OUT = path.join(__dirname, '..', '..', 'docs', 'email-templates');
const NOTE = 'If you did not ask for this, you can ignore this email.';

// {{ .ConfirmationURL }} etc. are filled in by Supabase when it sends the email.
const TEMPLATES = [
  {
    file: 'confirm-signup.html', name: 'Confirm signup', subject: `Confirm your email for ${CLINIC}`,
    heading: 'Welcome! Please confirm your email',
    lines: ['Thank you for creating an account. Press the button below to confirm your email address. After that you can book and manage your dental appointments online.'],
    buttonText: 'Confirm my email',
  },
  {
    file: 'reset-password.html', name: 'Reset Password', subject: `Reset your ${CLINIC} password`,
    heading: 'Reset your password',
    lines: ['We received a request to reset the password of your account. Press the button below to choose a new password.'],
    buttonText: 'Choose a new password',
  },
  {
    file: 'magic-link.html', name: 'Magic Link', subject: `Your ${CLINIC} sign-in link`,
    heading: 'Your sign-in link',
    lines: ['Press the button below to sign in. The link works once and expires soon.'],
    buttonText: 'Sign in',
  },
  {
    file: 'change-email.html', name: 'Change Email Address', subject: `Confirm your new email for ${CLINIC}`,
    heading: 'Confirm your new email address',
    lines: ['You asked to change the email of your account from {{ .Email }} to {{ .NewEmail }}. Press the button below to confirm the change.'],
    buttonText: 'Confirm new email',
  },
  {
    file: 'invite-user.html', name: 'Invite user', subject: `You are invited to ${CLINIC}`,
    heading: 'You have been invited',
    lines: [`The clinic created an account for you at ${CLINIC}. Press the button below to accept the invitation and set your password.`],
    buttonText: 'Accept the invitation',
  },
  {
    file: 'reauthentication.html', name: 'Reauthentication', subject: `Your ${CLINIC} confirmation code`,
    heading: 'Confirm it is you',
    lines: ['Enter this code in the app to continue:', '{{ .Token }}'],
  },
];

fs.mkdirSync(OUT, { recursive: true });
for (const t of TEMPLATES) {
  const html = emailLayout({
    heading: t.heading, lines: t.lines, buttonText: t.buttonText, buttonUrl: '{{ .ConfirmationURL }}',
    afterButton: t.buttonText ? ['If the button does not work, copy this link into your browser: {{ .ConfirmationURL }}', NOTE] : [NOTE],
    footer: `${CLINIC} · This is an automatic email about your account.`,
  });
  fs.writeFileSync(path.join(OUT, t.file), html);
}
const readme = [
  '# Supabase Auth email templates',
  '',
  'Same look as the appointment emails (made by `server/services/emailTemplates.js`).',
  'To regenerate after a design change: `npm --prefix server run emails:auth`.',
  '',
  'Paste each one in Supabase: **Authentication → Emails → Templates**, choose the template,',
  'set the **Subject**, switch the body to **Source** and replace it with the file contents, then **Save**.',
  'The sender name/address comes from **Authentication → Emails → SMTP Settings** (Resend), so use the',
  'same sender as `EMAIL_FROM` for every email to come from the clinic.',
  '',
  '| Supabase template | Subject | File |',
  '|---|---|---|',
  ...TEMPLATES.map((t) => `| ${t.name} | ${t.subject} | ${t.file} |`),
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'README.md'), readme);
console.log(`Wrote ${TEMPLATES.length} templates to docs/email-templates/`);
