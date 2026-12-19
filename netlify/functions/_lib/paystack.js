import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './util.js';

const BASE = 'https://api.paystack.co';
const key = () => { if (!process.env.PAYSTACK_SECRET_KEY) throw new HttpError(503, 'Online payments are not configured yet.'); return process.env.PAYSTACK_SECRET_KEY; };

async function call(path, init = {}) {
  const res = await fetch(BASE + path, { ...init, headers: { authorization: `Bearer ${key()}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status === false) throw new HttpError(502, data.message || 'Payment provider error.');
  return data;
}

export const initializeTransaction = ({ email, amountNaira, reference, callbackUrl, metadata }) =>
  call('/transaction/initialize', { method: 'POST', body: JSON.stringify({ email, amount: Math.round(amountNaira * 100), currency: 'NGN', reference, callback_url: callbackUrl, metadata }) });

export const verifyTransaction = (reference) => call(`/transaction/verify/${encodeURIComponent(reference)}`);

/** Constant-time check of Paystack's x-paystack-signature (HMAC-SHA512 of the raw body with the secret key). */
export function validSignature(rawBody, signature) {
  if (!signature || !process.env.PAYSTACK_SECRET_KEY) return false;
  const expected = createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && timingSafeEqual(a, b);
}
