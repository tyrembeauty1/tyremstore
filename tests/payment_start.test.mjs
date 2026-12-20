// startPayment(): when Paystack refuses, stock must be released and the payment row marked failed. Mock Supabase + Paystack.
import assert from 'node:assert/strict';
const KEY = 'sk_test_' + 'f0e1d2c3b4'.repeat(4);
process.env.SUPABASE_URL = 'https://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-for-tests'; process.env.PAYSTACK_SECRET_KEY = `"${KEY}"\n`; process.env.SITE_URL = 'https://shop.test';
const logs = []; const origErr = console.error; console.error = (...a) => logs.push(a.join(' '));
const seen = []; let paystackReply;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || 'GET'; seen.push(`${m} ${url.replace('https://sb.test/rest/v1/', '')}`);
  const j = (s, b) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
  if (url.startsWith('https://api.paystack.co')) return paystackReply();
  if (url.includes('/rpc/')) return j(200, null);
  if (url.includes('/rest/v1/orders') && m === 'GET') return j(200, { id: 'o1', order_number: 'TB-100', access_token: 'tok', email: 'a@b.co', total: 5500, payment_status: 'pending', fulfilment_status: 'awaiting_payment' });
  return j(m === 'POST' ? 201 : 204);
};
const { startPayment } = await import('../netlify/functions/_lib/orders.js');
const order = { id: 'o1' };

// A) Paystack refuses the key
paystackReply = () => new Response(JSON.stringify({ status: false, message: 'Invalid key' }), { status: 401 });
let err; try { await startPayment(order); } catch (e) { err = e; }
assert.equal(err.extra.code, 'PAYSTACK_AUTH_FAILED'); assert.equal(err.status, 502);
assert.ok(seen.some((s) => s.startsWith('POST rpc/reserve_order_stock')), 'stock reserved first');
assert.ok(seen.some((s) => s.startsWith('PATCH payments')), 'payment row marked failed');
assert.ok(seen.some((s) => s.startsWith('POST rpc/release_order_stock')), 'reserved stock released');
assert.ok(logs.some((l) => l.includes('[payment-start-failed]') && l.includes('PAYSTACK_AUTH_FAILED') && l.includes('TB-100')));
assert.ok(!logs.join('\n').includes(KEY) && !logs.join('\n').includes('a@b.co'), 'no key or email in logs');

// B) Success path: returns the Paystack URL and does NOT release stock
seen.length = 0;
paystackReply = () => new Response(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.paystack.com/abc', reference: 'x' } }), { status: 200 });
const ok = await startPayment(order);
assert.equal(ok.authorization_url, 'https://checkout.paystack.com/abc'); assert.ok(ok.reference.startsWith('TB-100-'));
assert.ok(!seen.some((s) => s.includes('release_order_stock')), 'no release on success');

// C) Paystack "succeeds" without a checkout URL: treated as a failure, stock released
seen.length = 0; paystackReply = () => new Response(JSON.stringify({ status: true, data: {} }), { status: 200 });
err = null; try { await startPayment(order); } catch (e) { err = e; }
assert.equal(err.extra.code, 'PAYSTACK_NO_AUTH_URL'); assert.ok(seen.some((s) => s.includes('release_order_stock')));
console.error = origErr; console.log('Payment start tests passed');
