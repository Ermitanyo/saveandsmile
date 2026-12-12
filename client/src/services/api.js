import { supabase } from '../lib/supabase.js';

// Used only when the server sends no message of its own (for example, the API server is down
// and the development proxy answers with an empty 502/504).
function fallbackMessage(status) {
  if (status === 400) return 'Some details are not valid. Please check the form and try again.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do this.';
  if (status === 404) return 'We could not find what you were looking for.';
  if (status === 409) return 'This could not be saved because the information has changed. Please refresh and try again.';
  if (status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  // Our API always answers errors with JSON, so a bare 500/502/503/504 means the API itself is down
  // (or the development proxy cannot reach it).
  if (status >= 500) {
    return 'Our booking system is temporarily unavailable. Please try again in a few minutes.';
  }
  return 'Something went wrong. Please try again. If it keeps happening, contact the clinic.';
}

// The Supabase access token of the signed-in person (supabase-js renews it automatically).
async function authHeader() {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session && data.session.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Small wrapper around fetch for talking to the Express API. The login token goes in the
// Authorization header; the API checks it with Supabase's public key.
// opts.csv: send body as CSV text instead of JSON. opts.text: return the answer as text (a file download).
async function request(method, url, body, opts = {}) {
  let res;
  try {
    const type = opts.csv ? 'text/csv' : 'application/json';
    const headers = { ...(await authHeader()), ...(body !== undefined ? { 'Content-Type': type } : {}) };
    res = await fetch(`/api${url}`, {
      method,
      headers,
      body: body === undefined ? undefined : (opts.csv ? body : JSON.stringify(body)),
    });
  } catch (e) {
    const err = new Error('We could not connect. Please check your internet connection and try again.');
    err.status = 0;
    throw err;
  }

  if (opts.text && res.ok) return res.text();
  let json = null;
  try { json = await res.json(); } catch (e) { /* empty body */ }

  if (!res.ok) {
    const err = new Error((json && json.message) || fallbackMessage(res.status));
    err.status = res.status;
    err.code = json && json.code;
    err.errors = (json && json.errors) || null;
    throw err;
  }
  return json;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
  put: (url, body = {}) => request('PUT', url, body),
  patch: (url, body = {}) => request('PATCH', url, body),
  delete: (url) => request('DELETE', url),
  postCsv: (url, text) => request('POST', url, text, { csv: true }),
  getText: (url) => request('GET', url, undefined, { text: true }),
};

export const qs = (params) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, v); });
  const s = q.toString();
  return s ? `?${s}` : '';
};
