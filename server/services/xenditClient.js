// Talks to Xendit's REST API (https://docs.xendit.co), using "Payment Sessions": Xendit hosts the
// payment page (card, GCash, Maya, ... whatever is enabled on the Xendit account).
// Auth is HTTP Basic: the secret API key as the username and an empty password.
// Test mode = the test secret key from Xendit Dashboard > Settings > API keys.
// Never log the key or full responses (they can contain customer details).
const config = require('../config');
const AppError = require('../utils/AppError');

const BASE = 'https://api.xendit.co';

const isConfigured = () => Boolean(config.xendit.secretKey);

async function call(method, path, body, extraHeaders = {}) {
  if (!isConfigured()) throw new AppError(503, 'Online payment is not available right now. Please pay at the clinic.', 'PAYMENTS_OFF');
  const auth = Buffer.from(`${config.xendit.secretKey}:`).toString('base64');
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', Accept: 'application/json', ...extraHeaders },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new AppError(503, 'We could not reach the payment service. Please try again in a moment.', 'PAYMENT_PROVIDER_UNAVAILABLE');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    // Xendit errors look like { error_code, message }. Log the code and message only (no customer data in them).
    console.error(`[xendit] ${method} ${path} -> ${res.status} ${json ? `${json.error_code || ''} ${json.message || ''}` : ''}`);
    if (res.status === 401) {
      console.error('[xendit] Xendit rejected XENDIT_SECRET_KEY. Copy the secret key from Xendit Dashboard -> Settings -> API keys into .env and restart the API.');
    }
    throw new AppError(502, 'The payment service could not process this request. Please try again or pay at the clinic.', 'PAYMENT_PROVIDER_ERROR');
  }
  return json;
}

/**
 * Creates a hosted payment page for a fixed amount (in pesos).
 * Returns { id: "ps-...", checkoutUrl }.
 * successUrl / cancelUrl are optional: Xendit only accepts HTTPS addresses, so on localhost we
 * leave them out and the patient comes back to the app by themselves.
 */
async function createCheckout({ amountPesos, description, reference, successUrl, cancelUrl, metadata }) {
  const json = await call('POST', '/sessions', {
    reference_id: reference,
    session_type: 'PAY',
    mode: 'PAYMENT_LINK',
    country: 'PH',
    currency: 'PHP',
    amount: amountPesos,
    capture_method: 'AUTOMATIC',
    description,
    ...(config.xendit.channels.length ? { allowed_payment_channels: config.xendit.channels } : {}),
    ...(successUrl ? { success_return_url: successUrl } : {}),
    ...(cancelUrl ? { cancel_return_url: cancelUrl } : {}),
    // metadata values as strings
    metadata: Object.fromEntries(Object.entries(metadata || {}).map(([k, v]) => [k, String(v)])),
  });
  return { id: json.payment_session_id, checkoutUrl: json.payment_link_url };
}

/** Reads a payment session. Returns { id, paid, paymentId, amountPesos, status }. */
async function retrieveCheckout(id) {
  const s = await call('GET', `/sessions/${encodeURIComponent(id)}`);
  return {
    id: s.payment_session_id,
    paid: s.status === 'COMPLETED',
    paymentId: s.payment_id || null,
    amountPesos: s.amount,
    status: s.status || null, // ACTIVE | COMPLETED | EXPIRED | CANCELED
  };
}

/** Closes an unpaid payment page so it can no longer be paid (hold expired, cancelled, paid at the desk). */
async function expireCheckout(id) {
  return call('POST', `/sessions/${encodeURIComponent(id)}/cancel`);
}

/** Refunds a paid Xendit payment ("py-..."). Returns { id, status } (status may be PENDING at first). */
async function refundPayment({ paymentId, amountPesos, reference }) {
  const json = await call('POST', '/v3/refunds', {
    reference_id: reference,
    payment_id: paymentId,
    reason: 'REQUESTED_BY_CUSTOMER',
    amount: amountPesos,
  }, { 'api-version': '2024-11-11' });
  if (json.status === 'FAILED') {
    console.error(`[xendit] refund failed: ${json.failure_code || ''}`);
    throw new AppError(502, 'The payment service could not refund this payment. Please refund it from the Xendit dashboard.', 'PAYMENT_PROVIDER_ERROR');
  }
  return { id: json.refund_id, status: json.status };
}

module.exports = { isConfigured, createCheckout, retrieveCheckout, expireCheckout, refundPayment };
