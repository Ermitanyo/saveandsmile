// Small wrapper around fetch for talking to the Express API.
// Cookies (the login token) are sent automatically because the app and API share one origin.
async function request(method, url, body) {
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    const err = new Error('Cannot reach the server. Check your connection and try again.');
    err.status = 0;
    throw err;
  }

  let json = null;
  try { json = await res.json(); } catch (e) { /* empty body */ }

  if (!res.ok) {
    const err = new Error((json && json.message) || 'Something went wrong');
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
};

export const qs = (params) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, v); });
  const s = q.toString();
  return s ? `?${s}` : '';
};
