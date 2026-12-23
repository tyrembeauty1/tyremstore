// Offline tests for the automated emails: logo, client-compatibility markup, sample/test emails, safety. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.SITE_URL = 'https://tyrembeauty.com.ng';
const E = await import('../netlify/functions/_lib/email.js');
const { LOGO_PNG_BASE64, LOGO_WIDTH, LOGO_HEIGHT } = await import('../netlify/functions/_lib/email-logo.js');
const contact = { email: 'hello@tyrembeauty.com.ng', whatsapp: '08122866488', whatsapp_link: 'https://wa.me/2348122866488', instagram_handle: '@tyrembeauty_' };

// 1. The embedded logo is the shipped file, a real PNG, undistorted, small
const file = readFileSync(new URL('../public/email-logo.png', import.meta.url));
assert.equal(Buffer.from(LOGO_PNG_BASE64, 'base64').compare(file), 0, 'embedded logo module matches public/email-logo.png');
assert.equal(file.subarray(1, 4).toString(), 'PNG');
assert.equal(file.readUInt32BE(16), LOGO_WIDTH); assert.equal(file.readUInt32BE(20), LOGO_HEIGHT);
const orig = readFileSync(new URL('../public/logo-black-full.png', import.meta.url));
const ratio = (w, h) => w / h;
assert.ok(Math.abs(ratio(orig.readUInt32BE(16), orig.readUInt32BE(20)) - ratio(LOGO_WIDTH, LOGO_HEIGHT)) < 0.03, 'aspect ratio of the original logo is preserved');
assert.ok(file.length < 40000, 'logo is small enough to attach to every email');

// 2. Shell markup: the things Gmail / Outlook / Zoho / Apple Mail need
const h = E.layout({ title: 'T <b>', body: '<p>x</p>', cta: { url: 'https://s.test/a?b=1&c=2', label: 'Go' }, contact });
assert.ok(h.includes('src="cid:tb-logo"'), 'embedded by default');
assert.match(h, /<img src="cid:tb-logo" alt="Tyrem Beauty" width="120" height="\d+"/, 'explicit width AND height attributes (Outlook ignores CSS sizes)');
assert.ok(h.includes('bgcolor="#FCC7CD"') && h.includes('bgcolor="#FFF0F2"'), 'bgcolor attributes as well as CSS backgrounds');
assert.ok(h.includes('name="color-scheme" content="light only"') && h.includes('supported-color-schemes'), 'light-only colour hints');
assert.ok(h.includes('prefers-color-scheme:dark'), 'dark-mode rules keep the brand colours');
assert.ok(h.includes('o:PixelsPerInch') && h.includes('<!--[if mso]>'), 'Outlook DPI fix');
assert.ok(/<td align="center" bgcolor="#C84D78"[^>]*><a href="https:\/\/s\.test\/a\?b=1&amp;c=2"/.test(h), 'bulletproof table button with escaped link');
assert.ok(h.includes('T &lt;b&gt;'), 'title is escaped');
assert.ok(!/<script|javascript:|<link /i.test(h), 'no scripts or external stylesheets');
assert.ok(!/src="\/[^/]/.test(h), 'no relative image address');
// spacing: header padding is tight (was 28px)
assert.ok(/class="tb-head"[^>]*padding:8px 24px 6px/.test(h), 'reduced header spacing');
// link mode: absolute https address of the website copy
const hl = E.layout({ title: 't', body: '', contact, logoMode: 'link' });
assert.ok(hl.includes('src="https://tyrembeauty.com.ng/email-logo.png"') && !hl.includes('cid:'));

// 3. SITE_URL typing mistakes can never break the logo or links
const url = (v) => { process.env.SITE_URL = v; return E.emailSiteUrl(); };
for (const v of ['https://tyrembeauty.com.ng', 'https://tyrembeauty.com.ng/', ' https://tyrembeauty.com.ng \n', '"https://tyrembeauty.com.ng"', 'tyrembeauty.com.ng', 'https://tyrembeauty.com.ng/shop/']) assert.equal(url(v), 'https://tyrembeauty.com.ng', JSON.stringify(v));
assert.equal(url('https://www.tyrembeauty.com.ng'), 'https://www.tyrembeauty.com.ng');
process.env.SITE_URL = 'https://tyrembeauty.com.ng';

// 4. logo mode setting
assert.equal(E.logoModeOf({ email_design: { logo_mode: 'link' } }), 'link');
for (const s of [undefined, {}, { email_design: {} }, { email_design: { logo_mode: 'x' } }]) assert.equal(E.logoModeOf(s), 'embedded');

// 5. Every automated email uses the shared shell, in both modes; test emails are clearly sample-only and leak nothing private
const expected = E.TEST_TEMPLATES.map((t) => t.id);
for (const mode of ['embedded', 'link']) {
  const all = E.sampleEmails({ contact, logoMode: mode, to: 'me@example.com' });
  assert.deepEqual(all.map((x) => x.id).sort(), [...expected].sort(), 'every template has a test email');
  for (const m of all) {
    assert.ok(m.subject.startsWith('[TEST] '), `${m.id} subject marked`);
    assert.ok(m.html.includes('TEST EMAIL.') && m.html.includes('Sample data only'), `${m.id} banner`);
    assert.ok(mode === 'embedded' ? m.html.includes('src="cid:tb-logo"') : m.html.includes('/email-logo.png'), `${m.id} logo (${mode})`);
    assert.ok(m.html.includes('bgcolor="#FCC7CD"') && m.html.includes('width="120"'), `${m.id} uses the shared shell`);
    assert.ok(!/Private Rd|08122866488 *<\/a>.*secret/.test(m.html));
  }
  const pick = all.find((x) => x.id === 'ready_for_pickup');
  assert.ok(!/Sample Street/.test(pick.html) && pick.html.includes('not shown in tests'), 'real private pickup address is never used in tests');
}
assert.ok(E.sampleEmails({ contact }).every((m) => m.html.includes('Sample') || m.id === 'test'), 'sample data is obviously fake');

// 6. Dashboard preview swaps cid for the same image as a data URI (browsers cannot show cid:)
const pv = E.previewHtml(h); assert.ok(!pv.includes('cid:') && pv.includes('src="data:image/png;base64,iVBOR'));

// 7. Admin-only: the test/preview/check actions sit behind requireAdmin (checked by calling the endpoint without a login)
const admin = (await import('../netlify/functions/admin-action.js')).default;
for (const action of ['test_email', 'preview_email', 'email_logo_check', 'email_templates']) {
  const r = await admin(new Request('https://s.test/api/admin-action', { method: 'POST', body: JSON.stringify({ action }) }), {});
  assert.equal(r.status, 401, `${action} requires login`);
}
console.log('Email tests passed');
