import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from './util.js';

const BASE = 'https://api.paystack.co';
const TIMEOUT_MS = 9000;
const CUSTOMER_MESSAGE = 'We could not start your payment right now. You have not been charged. Please try again in a few minutes, or contact us.';

// Characters that sneak in when a key is copied from a web page or terminal: no-break space, zero-width
// characters, direction marks, byte-order mark.
const HIDDEN = /[\u00a0\u1680\u180e\u2000-\u200f\u2028\u2029\u202a-\u202f\u205f-\u2064\ufeff\u3000]/g;

/**
 * Reads PAYSTACK_SECRET_KEY and cleans the mistakes people make when pasting it into Netlify:
 * leading/trailing spaces or new lines, surrounding quotes, a pasted "Bearer " or "PAYSTACK_SECRET_KEY=" prefix,
 * and invisible characters. A correct key passes through unchanged.
 *
 * Returns only SAFE facts about the key (never the key itself, except `key`, which stays inside this module's callers
 * and must never be logged or returned to a browser).
 */
export function readKey(raw = process.env.PAYSTACK_SECRET_KEY) {
  if (raw == null || String(raw) === '') return { key: '', issues: ['missing'], mode: 'missing', length: 0, headerSafe: false, fingerprint: null };
  let k = String(raw);
  const issues = new Set();
  const step = (name, fn) => { const next = fn(k); if (next !== k) issues.add(name); k = next; };
  for (let i = 0; i < 3; i++) {                      // a few passes handle combinations, e.g. quotes around a trailing newline
    step('hidden_characters', (s) => s.replace(HIDDEN, ''));
    step('spaces_or_newlines', (s) => s.trim());
    step('name_prefix', (s) => s.replace(/^PAYSTACK_SECRET_KEY\s*[=:]\s*/i, ''));
    step('quotes', (s) => s.replace(/^(["'`])([\s\S]*)\1$/, '$2'));
    step('bearer_prefix', (s) => s.replace(/^Bearer\s+/i, ''));
  }
  const mode = /^sk_test_/.test(k) ? 'test' : /^sk_live_/.test(k) ? 'live' : /^pk_/.test(k) ? 'public_key' : k ? 'unrecognised' : 'missing';
  return {
    key: k, issues: [...issues], mode, length: k.length,
    headerSafe: /^[\x21-\x7e]+$/.test(k),            // printable ASCII, no spaces: the only thing that can go in an HTTP header
    fingerprint: k ? createHash('sha256').update(k).digest('hex').slice(0, 8) : null,   // one-way; cannot be reversed into the key
  };
}

/** Safe, loggable description of the key (no secret). */
const keyFacts = (r) => ({ key_mode: r.mode, key_length: r.length, key_fingerprint: r.fingerprint, key_cleaned: r.issues });

/** One structured line in the Netlify function log. Never includes the key, headers, request bodies or customer details. */
export function logPaystackProblem(code, r, extra = {}) {
  try { console.error('[paystack]', JSON.stringify({ code, ...keyFacts(r), ...extra })); } catch { /* logging must never break checkout */ }
}

/** The one place the key is read for payments (initialise, verify, webhook all use this). */
function secretKey() {
  const r = readKey();
  if (!r.key) { logPaystackProblem('PAYSTACK_KEY_MISSING', r); throw new HttpError(503, 'Online payments are not configured yet.', { code: 'PAYSTACK_KEY_MISSING' }); }
  if (r.mode === 'public_key') { logPaystackProblem('PAYSTACK_KEY_IS_PUBLIC', r); throw new HttpError(503, CUSTOMER_MESSAGE, { code: 'PAYSTACK_KEY_IS_PUBLIC' }); }
  if (!r.headerSafe) { logPaystackProblem('PAYSTACK_KEY_MALFORMED', r); throw new HttpError(503, CUSTOMER_MESSAGE, { code: 'PAYSTACK_KEY_MALFORMED' }); }
  return r.key;
}

const errName = (e) => (e?.name === 'TimeoutError' || e?.name === 'AbortError') ? 'timeout' : 'unreachable';

async function call(path, label, init = {}, ctx = {}) {
  const key = secretKey();
  let res;
  try {
    res = await fetch(BASE + path, { ...init, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    const code = errName(e) === 'timeout' ? 'PAYSTACK_TIMEOUT' : 'PAYSTACK_UNREACHABLE';
    logPaystackProblem(code, readKey(), { endpoint: label, error_name: e?.name, network_code: e?.cause?.code, ...ctx });
    throw new HttpError(502, CUSTOMER_MESSAGE, { code });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.status === false) {
    const message = String(data?.message || '').slice(0, 200);       // Paystack's own wording, e.g. "Invalid key"
    const authFailed = res.status === 401 || /invalid key/i.test(message);
    const code = authFailed ? 'PAYSTACK_AUTH_FAILED' : !data ? 'PAYSTACK_BAD_RESPONSE' : 'PAYSTACK_REJECTED';
    logPaystackProblem(code, readKey(), { endpoint: label, http_status: res.status, paystack_message: message, ...ctx });
    throw new HttpError(502, CUSTOMER_MESSAGE, { code });
  }
  return data;
}

export const initializeTransaction = ({ email, amountNaira, reference, callbackUrl, metadata }, ctx = {}) =>
  call('/transaction/initialize', 'initialize', { method: 'POST', body: JSON.stringify({ email, amount: Math.round(amountNaira * 100), currency: 'NGN', reference, callback_url: callbackUrl, metadata }) }, ctx);

export const verifyTransaction = (reference) => call(`/transaction/verify/${encodeURIComponent(reference)}`, 'verify');

/** Constant-time check of Paystack's x-paystack-signature (HMAC-SHA512 of the raw body with the same cleaned secret key). */
export function validSignature(rawBody, signature) {
  const { key } = readKey();
  if (!signature || !key) return false;
  const expected = createHmac('sha512', key).update(rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * READ-ONLY connectivity check used by the admin "Check Paystack connection" button.
 * Makes one GET request (list one transaction) purely to see whether Paystack accepts the key.
 * Only Paystack's status flag and message are read; the response body (which contains customer/transaction details)
 * is discarded and never logged or returned. Creates, changes and charges nothing.
 */
export async function checkPaystackAuth() {
  const r = readKey();
  const out = {
    key: { present: Boolean(r.key), mode: r.mode, length: r.length, fingerprint: r.fingerprint, cleaned: r.issues, usable: Boolean(r.key) && r.mode !== 'public_key' && r.headerSafe },
    paystack: { reached: false, http_status: null, authenticated: false, message: null, problem: null },
  };
  if (!out.key.usable) { out.paystack.problem = 'not_tried'; return out; }
  try {
    const res = await fetch(`${BASE}/transaction?perPage=1`, { method: 'GET', headers: { authorization: `Bearer ${r.key}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = await res.json().catch(() => null);
    out.paystack = { reached: true, http_status: res.status, authenticated: res.ok && data?.status === true, message: String(data?.message || '').slice(0, 120) || null, problem: null };
    if (!out.paystack.authenticated) out.paystack.problem = (res.status === 401 || /invalid key/i.test(out.paystack.message || '')) ? 'auth_failed' : 'rejected';
  } catch (e) {
    out.paystack.problem = errName(e);
  }
  return out;
}

/** Plain-English next steps for the admin, based only on the safe facts above. */
export function paystackAdvice(res, { siteUrl, webhookUrl }) {
  const a = [];
  const { key, paystack } = res;
  if (!key.present) a.push('No PAYSTACK_SECRET_KEY reached the backend. In Netlify open Site configuration > Environment variables, make sure PAYSTACK_SECRET_KEY exists, its scopes include Functions and Runtime, and its value applies to the Production context. Then redeploy.');
  else if (key.mode === 'public_key') a.push('The value starts with pk_. That is the PUBLIC key. Paste the SECRET key (starts with sk_test_ or sk_live_) instead.');
  else if (!key.usable) a.push('The value still contains characters that cannot be sent to Paystack. Delete the variable and paste the key again straight from the Paystack dashboard.');
  if (key.present && key.mode === 'unrecognised') a.push('The value does not start with sk_test_ or sk_live_. It may be the wrong item (for example a webhook secret or an email password).');
  if (key.cleaned.length && key.present) a.push(`The stored value had extra characters (${key.cleaned.join(', ').replace(/_/g, ' ')}). The store now removes them automatically, but please re-paste the key cleanly in Netlify when convenient.`);
  if (paystack.problem === 'auth_failed') a.push(`Paystack refused this key (it said: "${paystack.message || 'Invalid key'}"). The backend has a ${key.mode} key of ${key.length} characters with fingerprint ${key.fingerprint}. Work out the fingerprint of the key you tested yourself (see the README, "Check the Paystack key fingerprint"). If the two fingerprints differ, Netlify holds a different value from the one you tested. Fix the Netlify value and redeploy. If they are the same, ask Paystack support whether the key was regenerated or the integration restricted.`);
  else if (paystack.problem === 'timeout' || paystack.problem === 'unreachable') a.push('The backend could not reach Paystack. This is usually temporary. Try again in a minute.');
  else if (paystack.problem === 'rejected') a.push(`Paystack answered but did not accept the request (HTTP ${paystack.http_status}). Message: "${paystack.message || 'none'}".`);
  if (paystack.authenticated) a.push(`Paystack accepted the ${key.mode} key. Payments can start. If a payment still fails, open the Netlify function log for "checkout" and look for a line starting [paystack], which names the cause.`);
  if (!process.env.SITE_URL || /placeholder|localhost|example\./i.test(siteUrl)) a.push(`SITE_URL is "${siteUrl}". Customers are sent back to this address after paying, so it must be your real site address (for example https://tyrembeauty.com.ng). Fix it in Netlify and redeploy.`);
  a.push(`The webhook address Paystack should call is: ${webhookUrl}`);
  return a;
}
