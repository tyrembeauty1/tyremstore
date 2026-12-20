// Offline tests for the Paystack integration. Paystack is replaced by a mock `fetch`, so nothing real is called.
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';

const CLEAN = 'sk_test_' + 'a1b2c3d4e5'.repeat(4);
const real = globalThis.fetch;
const logs = [];
const origErr = console.error, origLog = console.log;
console.error = (...a) => logs.push(a.map(String).join(' '));
console.log = (...a) => logs.push(a.map(String).join(' '));

const P = await import('../netlify/functions/_lib/paystack.js');
const { HttpError } = await import('../netlify/functions/_lib/util.js');
const setKey = (v) => { if (v === undefined) delete process.env.PAYSTACK_SECRET_KEY; else process.env.PAYSTACK_SECRET_KEY = v; };
const calls = [];
const mock = (impl) => { calls.length = 0; globalThis.fetch = async (url, init) => { calls.push({ url, init }); return impl(url, init); }; };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const rejects = async (fn) => { try { await fn(); } catch (e) { return e; } assert.fail('expected an error'); };

// 1. Key cleaning: every common paste mistake still yields exactly the real key
const messy = [CLEAN, `${CLEAN}\n`, `${CLEAN}\r\n`, `  ${CLEAN}  `, `"${CLEAN}"`, `'${CLEAN}'`, `"${CLEAN}"\n`, `Bearer ${CLEAN}`, `PAYSTACK_SECRET_KEY=${CLEAN}`,
  `PAYSTACK_SECRET_KEY="${CLEAN}"`, `\u00a0${CLEAN}`, `${CLEAN}\u200b`, `\ufeff${CLEAN}`, `${CLEAN}\u00a0\n`];
for (const m of messy) {
  const r = P.readKey(m);
  assert.equal(r.key, CLEAN, `cleans ${JSON.stringify(m).replace(CLEAN, '<key>')}`);
  assert.equal(r.mode, 'test'); assert.equal(r.headerSafe, true); assert.equal(r.length, CLEAN.length);
  assert.equal(r.fingerprint, createHash('sha256').update(CLEAN).digest('hex').slice(0, 8));
}
assert.deepEqual(P.readKey(CLEAN).issues, [], 'a correct key is reported as untouched');
assert.ok(P.readKey(`"${CLEAN}"`).issues.includes('quotes'));
assert.equal(P.readKey(undefined).mode, 'missing'); assert.equal(P.readKey('').mode, 'missing');
assert.equal(P.readKey('pk_test_abc').mode, 'public_key');
assert.equal(P.readKey('sk_live_abc').mode, 'live');
assert.equal(P.readKey('hello').mode, 'unrecognised');
assert.equal(P.readKey('sk_test_caf\u00e9').headerSafe, false);
assert.equal(P.readKey('sk_test_a b').headerSafe, false, 'inner space is not header-safe');

// 2. The Authorization header is exactly "Bearer <clean key>", for initialise AND verify, even from a messy env value
setKey(`"${CLEAN}"\r\n`);
mock(() => reply(200, { status: true, message: 'ok', data: { authorization_url: 'https://checkout.paystack.com/x', reference: 'R1' } }));
const tx = await P.initializeTransaction({ email: 'ada@example.com', amountNaira: 5500, reference: 'R1', callbackUrl: 'https://s.test/cb', metadata: {} }, { order_number: 'TB-1' });
assert.equal(tx.data.authorization_url, 'https://checkout.paystack.com/x');
assert.equal(calls[0].init.headers.authorization, `Bearer ${CLEAN}`);
assert.equal(calls[0].url, 'https://api.paystack.co/transaction/initialize');
assert.equal(JSON.parse(calls[0].init.body).amount, 550000, 'amount is naira x 100 (kobo)');
assert.equal(JSON.parse(calls[0].init.body).currency, 'NGN');
await P.verifyTransaction('TB-1-abc');
assert.equal(calls[1].init.headers.authorization, `Bearer ${CLEAN}`);
assert.equal(calls[1].url, 'https://api.paystack.co/transaction/verify/TB-1-abc');

// 3. Paystack says "Invalid key": customer gets a safe message; the log names the cause; nothing sensitive is logged
setKey(CLEAN); logs.length = 0;
mock(() => reply(401, { status: false, message: 'Invalid key' }));
let e = await rejects(() => P.initializeTransaction({ email: 'secret.customer@example.com', amountNaira: 100, reference: 'R2', callbackUrl: 'x', metadata: { phone: '08000000000' } }, { order_number: 'TB-2' }));
assert.ok(e instanceof HttpError); assert.equal(e.status, 502); assert.equal(e.extra.code, 'PAYSTACK_AUTH_FAILED');
assert.ok(!/invalid key/i.test(e.message), 'customer does not see Paystack internals');
const line = logs.find((l) => l.includes('[paystack]'));
assert.ok(line.includes('PAYSTACK_AUTH_FAILED') && line.includes('"http_status":401') && line.includes('Invalid key') && line.includes('"endpoint":"initialize"') && line.includes('"order_number":"TB-2"'));
const everything = logs.join('\n');
for (const secret of [CLEAN, 'Bearer', 'secret.customer@example.com', '08000000000']) assert.ok(!everything.includes(secret), `log must not contain ${secret.slice(0, 12)}…`);
assert.ok(everything.includes(P.readKey(CLEAN).fingerprint), 'log carries the one-way fingerprint');

// other failure shapes
mock(() => reply(400, { status: false, message: 'Invalid Amount Sent' }));
e = await rejects(() => P.verifyTransaction('x')); assert.equal(e.extra.code, 'PAYSTACK_REJECTED');
mock(() => new Response('<html>502</html>', { status: 502 }));
e = await rejects(() => P.verifyTransaction('x')); assert.equal(e.extra.code, 'PAYSTACK_BAD_RESPONSE');
mock(() => { const err = new Error('fetch failed'); err.cause = { code: 'ENOTFOUND' }; throw err; });
e = await rejects(() => P.verifyTransaction('x')); assert.equal(e.extra.code, 'PAYSTACK_UNREACHABLE'); assert.equal(e.status, 502);
mock(() => { const err = new Error('t'); err.name = 'TimeoutError'; throw err; });
e = await rejects(() => P.verifyTransaction('x')); assert.equal(e.extra.code, 'PAYSTACK_TIMEOUT');

// 4. Bad keys fail locally and clearly, without calling Paystack
for (const [val, code, status] of [[undefined, 'PAYSTACK_KEY_MISSING', 503], ['pk_test_zzz', 'PAYSTACK_KEY_IS_PUBLIC', 503], ['sk_test_caf\u00e9', 'PAYSTACK_KEY_MALFORMED', 503]]) {
  setKey(val); mock(() => reply(200, {}));
  e = await rejects(() => P.verifyTransaction('x'));
  assert.equal(e.extra.code, code); assert.equal(e.status, status); assert.equal(calls.length, 0, 'no request sent');
}

// 5. Webhook signature uses the same cleaned key (previously a padded env value broke every webhook)
const body = JSON.stringify({ event: 'charge.success', data: { reference: 'R9' } });
const sig = createHmac('sha512', CLEAN).update(body).digest('hex');
for (const v of [CLEAN, `${CLEAN}\n`, `"${CLEAN}"`]) { setKey(v); assert.equal(P.validSignature(body, sig), true); }
setKey(CLEAN);
assert.equal(P.validSignature(body, sig.replace(/.$/, (c) => (c === '0' ? '1' : '0'))), false, 'tampered signature');
assert.equal(P.validSignature(body + ' ', sig), false, 'tampered body');
assert.equal(P.validSignature(body, ''), false); assert.equal(P.validSignature(body, undefined), false);
setKey(undefined); assert.equal(P.validSignature(body, sig), false, 'no key => never valid');

// 6. Diagnostic: read-only GET; never returns the key, headers or the transaction data Paystack sends back
setKey(CLEAN);
mock(() => reply(200, { status: true, message: 'Transactions retrieved', data: [{ id: 1, customer: { email: 'private.person@example.com' }, amount: 123456, reference: 'TB-SECRETREF' }] }));
let d = await P.checkPaystackAuth();
assert.equal(calls.length, 1); assert.equal(calls[0].init.method, 'GET'); assert.equal(calls[0].init.body, undefined);
assert.equal(calls[0].url, 'https://api.paystack.co/transaction?perPage=1');
assert.equal(d.paystack.authenticated, true); assert.equal(d.key.mode, 'test'); assert.equal(d.key.length, CLEAN.length);
let dump = JSON.stringify(d) + JSON.stringify(P.paystackAdvice(d, { siteUrl: 'https://tyrembeauty.com.ng', webhookUrl: 'https://tyrembeauty.com.ng/api/paystack-webhook' }));
for (const secret of [CLEAN, 'private.person@example.com', 'TB-SECRETREF', '123456', 'Bearer']) assert.ok(!dump.includes(secret), `diagnostic must not contain ${secret.slice(0, 10)}`);
mock(() => reply(401, { status: false, message: 'Invalid key' }));
d = await P.checkPaystackAuth();
assert.equal(d.paystack.authenticated, false); assert.equal(d.paystack.problem, 'auth_failed'); assert.equal(d.paystack.http_status, 401);
let adv = P.paystackAdvice(d, { siteUrl: 'https://tyrembeauty.com.ng', webhookUrl: 'w' }).join('\n');
assert.ok(adv.includes(d.key.fingerprint) && !adv.includes(CLEAN));
setKey('pk_test_abc'); mock(() => reply(200, {}));
d = await P.checkPaystackAuth(); assert.equal(calls.length, 0, 'public key: not even tried'); assert.equal(d.paystack.problem, 'not_tried');
setKey(undefined); d = await P.checkPaystackAuth(); assert.equal(d.key.present, false);
adv = P.paystackAdvice(d, { siteUrl: 'http://localhost:8888', webhookUrl: 'w' }).join('\n'); assert.ok(/Environment variables/.test(adv) && /SITE_URL/.test(adv));
mock(() => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); }); setKey(CLEAN);
d = await P.checkPaystackAuth(); assert.equal(d.paystack.problem, 'timeout');

// 7. The diagnostic endpoint refuses anyone who is not a signed-in admin (checked before anything else runs)
globalThis.fetch = real;
const diag = (await import('../netlify/functions/admin-payment-check.js')).default;
let r = await diag(new Request('https://s.test/api/admin-payment-check', { method: 'POST' }), {});
assert.equal(r.status, 401, 'no login => 401');
r = await diag(new Request('https://s.test/api/admin-payment-check', { method: 'GET' }), {});
assert.equal(r.status, 405, 'GET not allowed');
const rb = await diag(new Request('https://s.test/api/admin-payment-check', { method: 'POST' }), {}).then((x) => x.text());
assert.ok(!rb.includes(CLEAN));

console.error = origErr; console.log = origLog;
console.log('Paystack tests passed');
