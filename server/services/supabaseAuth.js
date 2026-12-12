// Supabase Auth on the server side.
//
// 1. verifyAccessToken: checks the login token the browser sends ("Authorization: Bearer ...").
//    Supabase signs tokens with a private key; we check them with the matching PUBLIC key that
//    Supabase publishes (JWKS). jose downloads and caches that key. Nothing secret is needed.
// 2. Admin helpers (create clinic accounts, demo accounts): these need SUPABASE_SECRET_KEY and
//    must only ever run on the server.
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { createClient } = require('@supabase/supabase-js');
const config = require('../config');
const AppError = require('../utils/AppError');

let jwks = null;
const issuer = () => `${config.supabase.url}/auth/v1`;

/** Returns the token's claims ({ sub, email, user_metadata, ... }) or null if it is not valid. */
async function verifyAccessToken(token) {
  if (!config.supabase.url) return null;
  if (!jwks) jwks = createRemoteJWKSet(new URL(`${issuer()}/.well-known/jwks.json`));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: issuer(), audience: 'authenticated' });
    return payload;
  } catch (err) {
    // Expired, tampered, or signed by another project: simply "not signed in". Only problems
    // downloading Supabase's public key (ERR_JWKS_...) are logged, so they are not mistaken for
    // "wrong password".
    if (err && String(err.code || '').startsWith('ERR_JWKS')) {
      console.warn('[auth] could not get the Supabase signing key:', err.code);
    }
    return null;
  }
}

let admin = null;
function adminClient() {
  if (!config.supabase.secretKey) {
    throw new AppError(503, 'Creating accounts is not set up yet. Add SUPABASE_SECRET_KEY to the server settings.', 'AUTH_ADMIN_OFF');
  }
  if (!admin) {
    admin = createClient(config.supabase.url, config.supabase.secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return admin.auth.admin;
}

/** Finds a Supabase login by email (small clinic: a few pages of users at most). */
async function findAuthUserByEmail(email) {
  const target = String(email).toLowerCase();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await adminClient().listUsers({ page, perPage: 200 });
    if (error) throw new AppError(502, 'Could not read the login accounts. Please try again.', 'AUTH_ADMIN_ERROR');
    const hit = data.users.find((u) => String(u.email).toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

/**
 * Creates a Supabase login that is already confirmed (the clinic vouches for it).
 * Returns the Supabase user id. If the email already has a Supabase login, that one is reused
 * only when `reuseExisting` is true (demo setup); otherwise it is an error.
 */
async function createConfirmedLogin({ email, password, name, reuseExisting = false }) {
  const { data, error } = await adminClient().createUser({
    email, password, email_confirm: true, user_metadata: { name },
  });
  if (!error) return data.user.id;
  const taken = /already|registered|exists/i.test(error.message || '');
  if (taken && reuseExisting) {
    const existing = await findAuthUserByEmail(email);
    if (existing) {
      await adminClient().updateUserById(existing.id, { password, email_confirm: true });
      return existing.id;
    }
  }
  if (taken) {
    throw new AppError(409, 'This email address already has a login. Use a different email.', 'EMAIL_TAKEN', { email: 'This email is already registered' });
  }
  console.error('[auth] creating a login failed:', error.status, error.code || '');
  if (/password/i.test(error.message || '')) {
    throw new AppError(400, 'The password is too weak. Use at least 8 characters with a letter and a number.', 'VALIDATION_ERROR', { password: 'Choose a stronger password' });
  }
  throw new AppError(502, 'We could not create the login. Please try again.', 'AUTH_ADMIN_ERROR');
}

/** Removes a Supabase login (used to undo a half-created account). Best effort. */
async function deleteLogin(authUserId) {
  try { await adminClient().deleteUser(authUserId); } catch (e) { /* ignore */ }
}

/**
 * What Supabase knows about a login: { exists, emailConfirmed }, or null when it cannot be checked
 * (no SUPABASE_SECRET_KEY, or Supabase did not answer).
 */
async function loginInfo(authUserId) {
  if (!config.supabase.url || !config.supabase.secretKey) return null;
  try {
    const { data, error } = await adminClient().getUserById(authUserId);
    if (error) return error.status === 404 || /not.?found/i.test(error.message || '') ? { exists: false, emailConfirmed: false } : null;
    return { exists: Boolean(data && data.user), emailConfirmed: Boolean(data && data.user && data.user.email_confirmed_at) };
  } catch (e) {
    return null;
  }
}

const adminConfigured = () => Boolean(config.supabase.url && config.supabase.secretKey);

module.exports = { verifyAccessToken, createConfirmedLogin, deleteLogin, findAuthUserByEmail, adminConfigured, loginInfo };
