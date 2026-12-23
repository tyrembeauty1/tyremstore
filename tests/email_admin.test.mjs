// Dashboard test-email actions end to end with a mock Supabase, Resend and website. Nothing real is called or changed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
process.env.SUPABASE_URL = 'https://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'x'; process.env.SITE_URL = ' "https://shop.test/" '; process.env.RESEND_API_KEY = 're_test_key_123'; process.env.EMAIL_FROM = 'Tyrem Beauty <orders@tyrembeauty.com.ng>';
const png = readFileSync(new URL('../public/email-logo.png', import.meta.url));
const SETTINGS = { contact: { email: 'hello@tyrembeauty.com.ng' }, pickup_private: { address: 'REAL PRIVATE ADDRESS 99' } };
const rows = [], resend = [], writes = []; let limiter = true;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || 'GET'; const J = (s, b, h = {}) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', ...h } });
  if (url.startsWith('https://api.resend.com')) { resend.push({ headers: init.headers, body: JSON.parse(init.body) }); return J(200, { id: 'rid' }); }
  if (url === 'https://shop.test/email-logo.png') return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
  if (url === 'https://shop.test/logo-black-full.png') return new Response(null, { status: 301, headers: { location: 'https://www.shop.test/logo-black-full.png' } });
  if (url.startsWith('https://sb.test/auth/v1/user')) return J(200, { id: 'u1', email: 'admin@x.com' });
  const path = decodeURIComponent(url.replace('https://sb.test/rest/v1/', ''));
  if (path.startsWith('rpc/check_rate_limit')) return J(200, limiter);
  if (path.startsWith('admin_users')) return J(200, { user_id: 'u1' });
  if (path.startsWith('settings')) { const keys = path.match(/in\.\(([^)]*)\)/)[1].split(',').map((k) => k.replace(/"/g, '')); return J(200, keys.filter((k) => SETTINGS[k]).map((k) => ({ key: k, value: SETTINGS[k] }))); }
  if (path.startsWith('email_log')) {
    if (m === 'POST') { const b = JSON.parse(init.body); const r = { id: 'id' + rows.length, attempts: 0, ...b }; rows.push(r); return J(201, { id: r.id }); }
    if (m === 'GET') return J(200, rows.find((r) => r.id === path.match(/id=eq\.([^&]+)/)[1]));
    return J(204);
  }
  if (['POST', 'PATCH', 'DELETE', 'PUT'].includes(m)) writes.push(`${m} ${path}`);
  return J(200, null);
};
const admin = (await import('../netlify/functions/admin-action.js')).default;
const call = async (action, extra = {}) => { const r = await admin(new Request('https://shop.test/api/admin-action', { method: 'POST', headers: { authorization: 'Bearer good-token' }, body: JSON.stringify({ action, ...extra }) }), {}); return { status: r.status, body: await r.json() }; };

// templates list
let r = await call('email_templates'); assert.equal(r.status, 200); assert.ok(r.body.templates.length >= 14 && r.body.templates.some((t) => t.id === 'order_confirmation'));

// send one test: one email, marked [TEST], sample data, inline logo attached, nothing else written
rows.length = 0; resend.length = 0; writes.length = 0;
r = await call('test_email', { template: 'order_confirmation', to: 'me@example.com' });
assert.equal(r.status, 200); assert.equal(rows.length, 1); assert.equal(resend.length, 1);
assert.equal(rows[0].to_email, 'me@example.com'); assert.equal(rows[0].template, 'test_order_confirmation'); assert.equal(rows[0].order_id, null, 'not tied to any order');
assert.ok(resend[0].body.subject.startsWith('[TEST] ')); assert.deepEqual(resend[0].body.to, ['me@example.com']);
assert.equal(resend[0].body.attachments[0].content_id, 'tb-logo'); assert.ok(resend[0].body.html.includes('src="cid:tb-logo"'));
assert.ok(resend[0].body.html.includes('TB-SAMPLE-0001') && !resend[0].body.html.includes('shop.test/shop'));
assert.ok(!JSON.stringify(resend[0]).includes('re_test_key_123') || resend[0].headers.authorization.includes('re_test_key_123'), 'key only in the auth header');
assert.deepEqual(writes, [], 'no order, payment, stock or other table was written (only the email log)');

// pickup test never contains the real private address
rows.length = 0; resend.length = 0;
await call('test_email', { template: 'ready_for_pickup' });
assert.equal(rows[0].to_email, 'admin@x.com', 'defaults to the admin login email');
assert.ok(!resend[0].body.html.includes('REAL PRIVATE ADDRESS'), 'private pickup address not used in tests');

// default template, bad input, unknown template, rate limit
r = await call('test_email', { to: 'not-an-email' }); assert.equal(r.status, 400);
r = await call('test_email', { template: 'nope', to: 'a@b.co' }); assert.equal(r.status, 400);
limiter = false; r = await call('test_email', { to: 'a@b.co' }); assert.equal(r.status, 429); limiter = true;

// logo mode 'link' is honoured, and then no attachment is sent
SETTINGS.email_design = { logo_mode: 'link' }; resend.length = 0;
await call('test_email', { template: 'delivered', to: 'a@b.co' });
assert.ok(resend[0].body.html.includes('src="https://shop.test/email-logo.png"') && !resend[0].body.attachments);
delete SETTINGS.email_design;

// preview shows the design without sending; logo is a data URI
rows.length = 0; resend.length = 0;
r = await call('preview_email', { template: 'dispatched' });
assert.equal(r.status, 200); assert.ok(r.body.html.includes('src="data:image/png;base64,') && !r.body.html.includes('cid:') && r.body.subject.startsWith('[TEST]'));
assert.equal(rows.length + resend.length, 0, 'preview sends and logs nothing');

// logo check reports the cleaned address, what the website answers, and typing problems in SITE_URL
r = await call('email_logo_check');
const c = r.body.check;
assert.equal(c.site_url_used, 'https://shop.test'); assert.equal(c.mode, 'embedded');
assert.equal(c.website_copy.status, 200); assert.equal(c.website_copy.content_type, 'image/png'); assert.equal(c.website_copy.is_png, true);
assert.equal(c.original_logo.status, 301); assert.equal(c.original_logo.redirects_to, 'https://www.shop.test/logo-black-full.png');
assert.ok(c.issues.some((i) => /quote marks/.test(i)) && c.issues.some((i) => /spaces/.test(i)));
assert.ok(c.embedded.bytes > 1000);
console.log('Email admin tests passed');
