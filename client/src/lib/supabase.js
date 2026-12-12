import { createClient } from '@supabase/supabase-js';

// Supabase Auth in the browser: sign up, sign in, confirm email, reset password.
// These two values are PUBLIC by design (they are in every visitor's browser). They only allow
// what Supabase Auth allows; our tables are closed to them by Row Level Security.
const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Read before Supabase clears it: did this page open from an email link ("signup" = confirm email)?
// If Supabase sends the link to the home page instead of /auth/callback, App still takes them home.
export const emailLinkType = typeof window === 'undefined' ? null
  : new URLSearchParams(window.location.hash.slice(1)).get('type');

export const supabase = url && publishableKey
  ? createClient(url, publishableKey, {
    auth: {
      persistSession: true,      // stay signed in after closing the tab
      autoRefreshToken: true,    // renew the short-lived access token in the background
      detectSessionInUrl: true,  // finish sign-in from the email confirmation / reset links
      flowType: 'implicit',      // links work even when opened on another device (e.g. the phone's mail app)
    },
  })
  : null;

export const authConfigured = Boolean(supabase);

/** Supabase error -> a message a patient understands. */
export function friendlyAuthError(error) {
  const code = (error && (error.code || error.error_code)) || '';
  const msg = (error && error.message) || '';
  const make = (message, appCode) => Object.assign(new Error(message), { code: appCode || code });
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return make('The email or password you entered is incorrect.');
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
    return make('Please confirm your email address first. Open the link we sent to your inbox (check Spam too).', 'EMAIL_NOT_CONFIRMED');
  }
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) return make('An account with this email address already exists. Try signing in instead.', 'EMAIL_TAKEN');
  if (code === 'weak_password' || /password should/i.test(msg)) return make('Please choose a stronger password: at least 8 characters with a letter and a number.', 'WEAK_PASSWORD');
  if (/rate limit|too many/i.test(msg) || code.startsWith('over_')) return make('Too many attempts. Please wait a few minutes and try again.', 'RATE_LIMITED');
  if (code === 'same_password') return make('Your new password must be different from the old one.');
  // Supabase could not send its email (usually the SMTP settings in the Supabase dashboard).
  if (/error sending .*email/i.test(msg)) {
    return make('We could not send the email right now, so your account was not created yet. Please try again in a few minutes or contact the clinic.', 'EMAIL_SEND_FAILED');
  }
  if (/fetch|network/i.test(msg)) return make('We could not connect. Please check your internet connection and try again.', 'NETWORK');
  return make('Something went wrong with signing in. Please try again. If it keeps happening, contact the clinic.');
}
