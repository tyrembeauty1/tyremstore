import { db, getSettings, siteUrl as rawSiteUrl } from './util.js';
import { LOGO_PNG_BASE64, LOGO_WIDTH, LOGO_HEIGHT } from './email-logo.js';

export const money = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');

const PINK = '#FCC7CD', BLUSH = '#FFF0F2', ROSE = '#C84D78', INK = '#111111';
const FONT = "'DM Sans',Helvetica,Arial,sans-serif", SERIF = "'Cormorant Garamond',Georgia,'Times New Roman',serif";
export const LOGO_CID = 'tb-logo';

/**
 * The site address used for every link and image in emails. Cleans the usual typing mistakes in SITE_URL
 * (spaces, quote marks, a missing https://, a trailing slash or path) so links and images never break.
 */
export function emailSiteUrl() {
  const raw = String(process.env.SITE_URL || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!raw) return rawSiteUrl();
  try { return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin; } catch { return rawSiteUrl(); }
}
const siteUrl = emailSiteUrl;

/** How the logo reaches the inbox: 'embedded' (travels inside the email; default) or 'link' (loaded from the website). */
export const logoModeOf = (settings) => (settings?.email_design?.logo_mode === 'link' ? 'link' : 'embedded');

/**
 * Shared email shell used by EVERY automated email.
 *  - Table layout with inline styles and bgcolor attributes (Gmail, Outlook desktop/web, Zoho, Apple Mail).
 *  - Logo is a flat PNG on the brand pink, so it stays readable even when an app darkens the surrounding colours.
 *  - Width/height attributes on the image (Outlook ignores CSS sizing), bulletproof button, light-only colour hints.
 */
export function layout({ preheader = '', title, body, cta, contact, logoMode = 'embedded', banner = '' }) {
  const c = contact || {};
  const mail = c.email || 'hello@tyrembeauty.com.ng';
  const src = logoMode === 'link' ? `${siteUrl()}/email-logo.png` : `cid:${LOGO_CID}`;
  const showW = 120, showH = Math.round((LOGO_HEIGHT * showW) / LOGO_WIDTH);
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(title)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
:root{color-scheme:light only;supported-color-schemes:light only}
body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table,td{mso-table-lspace:0;mso-table-rspace:0}
img{-ms-interpolation-mode:bicubic;border:0;outline:none;text-decoration:none}
@media (prefers-color-scheme:dark){
  .tb-bg{background:${BLUSH} !important}.tb-card{background:#FFFAFA !important}.tb-head{background:${PINK} !important}
  .tb-ink{color:${INK} !important}.tb-txt{color:#222222 !important}.tb-foot{color:#555555 !important}.tb-link{color:${ROSE} !important}
}
@media only screen and (max-width:620px){.tb-pad{padding-left:20px !important;padding-right:20px !important}}
</style>
</head>
<body class="tb-bg" bgcolor="${BLUSH}" style="margin:0;padding:0;background:${BLUSH};font-family:${FONT};color:${INK};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${BLUSH};">${esc(preheader)}</div>
<table role="presentation" class="tb-bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BLUSH}" style="background:${BLUSH};"><tr><td align="center" style="padding:20px 12px;">
<table role="presentation" class="tb-card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFAFA" style="max-width:600px;background:#FFFAFA;border-radius:16px;overflow:hidden;">
<tr><td class="tb-head" align="center" bgcolor="${PINK}" style="background:${PINK};padding:8px 24px 6px;line-height:0;font-size:0;">
<img src="${src}" alt="Tyrem Beauty" width="${showW}" height="${showH}" style="display:block;margin:0 auto;width:${showW}px;height:${showH}px;max-width:100%;border:0;outline:none;text-decoration:none;border-radius:10px;font-family:${SERIF};font-size:20px;line-height:1.2;color:${INK};">
</td></tr>
<tr><td class="tb-pad" style="padding:28px 28px 8px;">
${banner}
<h1 class="tb-ink" style="font-family:${SERIF};font-weight:600;font-size:28px;line-height:1.2;margin:0 0 16px;color:${INK};">${esc(title)}</h1>
<div class="tb-txt" style="font-family:${FONT};font-size:15px;line-height:1.6;color:#222222;">${body}</div>
${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px;"><tr><td align="center" bgcolor="${ROSE}" style="background:${ROSE};border-radius:999px;mso-padding-alt:14px 26px;"><a href="${esc(cta.url)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(cta.label)}</a></td></tr></table>` : ''}
</td></tr>
<tr><td class="tb-pad tb-foot" style="padding:22px 28px 28px;font-family:${FONT};font-size:13px;line-height:1.6;color:#555555;border-top:1px solid ${PINK};">
Need help? Email <a class="tb-link" href="mailto:${esc(mail)}" style="color:${ROSE};">${esc(mail)}</a>
${c.whatsapp_link ? ` or WhatsApp <a class="tb-link" href="${esc(c.whatsapp_link)}" style="color:${ROSE};">${esc(c.whatsapp || '')}</a>` : ''}.
${c.instagram_handle ? `<br>Instagram ${esc(c.instagram_handle)}` : ''}
</td></tr></table></td></tr></table></body></html>`;
}

/** For the in-dashboard preview only: browsers cannot show cid: images, so swap in the same picture as a data URI. */
export const previewHtml = (html) => String(html).split(`cid:${LOGO_CID}`).join(`data:image/png;base64,${LOGO_PNG_BASE64}`);

export function itemsTable(items) {
  const rows = items.map((i) => `<tr><td style="padding:8px 0;border-bottom:1px solid ${PINK};">${esc(i.product_name)}${i.variant_name ? ` <span style="color:#666;">— ${esc(i.variant_name)}</span>` : ''}<br><span style="color:#666;font-size:13px;">Qty ${i.quantity} × ${money(i.unit_price)}${i.unit_price < i.unit_price_regular ? ` <s>${money(i.unit_price_regular)}</s>` : ''}</span></td>
    <td align="right" style="padding:8px 0;border-bottom:1px solid ${PINK};white-space:nowrap;">${money(i.line_total)}</td></tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:12px 0;">${rows}</table>`;
}

export function totalsTable(o) {
  const row = (l, v, b) => `<tr><td style="padding:3px 0;${b ? 'font-weight:700;' : ''}">${l}</td><td align="right" style="padding:3px 0;${b ? 'font-weight:700;' : ''}">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:8px 0 16px;">
    ${row('Subtotal', money(o.subtotal))}${o.discount_total ? row('Discount', '−' + money(o.discount_total)) : ''}
    ${o.fulfilment_method === 'delivery' ? row('Delivery', o.delivery_fee ? money(o.delivery_fee) : 'Free') : row(o.fulfilment_method === 'pickup' ? 'Self pickup' : 'Your own dispatch rider', 'No fee')}
    ${row('Total', money(o.total), true)}</table>`;
}

const addr = (o) => [o.ship_house_number, o.ship_street, o.ship_area, o.ship_city, o.ship_state].filter(Boolean).join(', ') + (o.ship_landmark ? ` (near ${o.ship_landmark})` : '');

/** Records the email, then sends it with Resend. dedupeKey makes repeated payment events harmless. */
export async function sendEmail({ to, template, subject, html, orderId, dedupeKey }) {
  const sb = db();
  const row = { to_email: to, template, subject, html, order_id: orderId || null, dedupe_key: dedupeKey || null, status: 'queued' };
  const { data: log, error } = await sb.from('email_log').insert(row).select('id').single();
  if (error) {
    if (error.code === '23505') return { skipped: 'duplicate' };       // already sent / queued for this event
    console.error('email_log insert failed', error); return { error: error.message };
  }
  return deliver(log.id);
}

export async function deliver(logId) {
  const sb = db();
  const { data: log } = await sb.from('email_log').select('*').eq('id', logId).single();
  if (!log) return { error: 'not found' };
  if (!process.env.RESEND_API_KEY) {
    await sb.from('email_log').update({ status: 'failed', error: 'RESEND_API_KEY is not configured', attempts: log.attempts + 1 }).eq('id', logId);
    return { error: 'not configured' };
  }
  try {
    const payload = { from: process.env.EMAIL_FROM || 'Tyrem Beauty <hello@tyrembeauty.com.ng>', to: [log.to_email], subject: log.subject, html: log.html };
    // Emails that reference the embedded logo carry it as an inline attachment (shown in the body, not as a file).
    if (String(log.html || '').includes(`cid:${LOGO_CID}`)) payload.attachments = [{ filename: 'tyrem-beauty-logo.png', content: LOGO_PNG_BASE64, content_id: LOGO_CID }];
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.message || `Resend responded ${res.status}`);
    await sb.from('email_log').update({ status: 'sent', sent_at: new Date().toISOString(), error: null, attempts: log.attempts + 1, provider_id: out.id }).eq('id', logId);
    return { sent: true };
  } catch (e) {
    await sb.from('email_log').update({ status: 'failed', error: String(e.message).slice(0, 500), attempts: log.attempts + 1 }).eq('id', logId);
    return { error: e.message };
  }
}

async function loadOrder(orderId) {
  const sb = db();
  const [{ data: o }, { data: items }] = await Promise.all([
    sb.from('orders').select('*').eq('id', orderId).single(),
    sb.from('order_items').select('*').eq('order_id', orderId),
  ]);
  return { o, items: items || [] };
}

const track = (o) => `${siteUrl()}/track?order=${encodeURIComponent(o.order_number)}`;

async function adminRecipients(s) {
  const list = (s.notifications?.admin_emails || []).filter(Boolean);
  if (list.length) return list;
  return [process.env.ADMIN_NOTIFY_EMAIL || s.contact?.email || 'hello@tyrembeauty.com.ng'];
}

/**
 * Builds the emails for an order event WITHOUT sending them. Returns [{ audience: 'customer'|'admin', template, subject, html, key }].
 * Used by the real order flow and by the dashboard's test emails, so a test always shows exactly what customers get.
 */
export function buildOrderEmails({ kind, o, items, s, extra = {}, banner = '' }) {
  const contact = s.contact || {}, logoMode = logoModeOf(s);
  const L = (p) => layout({ ...p, contact, logoMode, banner });
  const summary = itemsTable(items) + totalsTable(o);
  const adminLink = { url: `${siteUrl()}/admin/orders/${o.id}`, label: 'Open order in dashboard' };
  const out = [];
  const customer = (template, subject, html, key) => out.push({ audience: 'customer', template, subject, html, key });
  const admin = (template, subject, html, key) => out.push({ audience: 'admin', template, subject, html, key });
  const hi = `<p>Hi ${esc(o.customer_name.split(' ')[0])},</p>`;
  const fulfilmentBlock = o.fulfilment_method === 'delivery'
    ? `<p><b>Delivering to:</b><br>${esc(addr(o))}<br>Estimated: ${o.est_days_min && o.est_days_max ? `${o.est_days_min} to ${o.est_days_max} working days` : 'we will confirm'}</p>`
    : o.fulfilment_method === 'pickup' ? `<p><b>Self pickup:</b> free. We will email you when your order is ready, with the pickup address.</p>`
    : `<p><b>Your own dispatch rider:</b> no delivery fee. We will email you collection instructions when your order is ready.</p>`;

  switch (kind) {
    case 'order_paid':
      customer('order_confirmation', `Order ${o.order_number} confirmed — thank you`, L({ preheader: 'We have received your payment.', title: 'Thank you for your order',
        body: `${hi}<p>We have received your payment for order <b>${esc(o.order_number)}</b>.</p>${summary}${fulfilmentBlock}`, cta: { url: track(o), label: 'Track your order' } }));
      if (extra.isQuoteOrder) customer('delivery_payment_confirmation', `Delivery payment received for ${o.order_number}`, L({ title: 'Delivery payment received',
        body: `${hi}<p>Your payment, including the confirmed delivery fee of ${money(o.delivery_fee)}, has been received for order <b>${esc(o.order_number)}</b>.</p>`, cta: { url: track(o), label: 'Track your order' } }));
      admin('admin_new_order', `New paid order ${o.order_number} — ${money(o.total)}`, L({ title: 'New paid website order',
        body: `<p><b>${esc(o.order_number)}</b> from ${esc(o.customer_name)} (${esc(o.email)}, ${esc(o.phone)})</p>${summary}<p>Fulfilment: ${esc(o.fulfilment_method)}${o.fulfilment_method === 'delivery' ? '<br>' + esc(addr(o)) : ''}</p>${o.customer_notes ? `<p>Customer note: ${esc(o.customer_notes)}</p>` : ''}${o.needs_attention ? `<p style="color:#b00020;"><b>Needs attention:</b> ${esc(o.attention_reason)}</p>` : ''}`, cta: adminLink }));
      if (extra.isQuoteOrder) admin('admin_delivery_paid', `Delivery payment confirmed — ${o.order_number}`, L({ title: 'Delivery payment confirmed', body: `<p>${esc(o.customer_name)} has paid ${money(o.total)} (delivery ${money(o.delivery_fee)}) for <b>${esc(o.order_number)}</b>.</p>`, cta: adminLink }));
      break;
    case 'quote_requested':
      admin('admin_quote_request', `Delivery quotation requested — ${o.order_number}`, L({ title: 'Delivery quotation requested',
        body: `<p>${esc(o.customer_name)} (${esc(o.email)}, ${esc(o.phone)}) needs a delivery fee for <b>${esc(o.order_number)}</b>.</p><p>${esc(addr(o))}</p>${summary}<p>Enter the delivery fee on the order to send them a secure payment link.</p>`, cta: adminLink }));
      break;
    case 'quote_payment_request':
      customer('delivery_quote', `Your delivery quotation for ${o.order_number}`, L({ preheader: 'Complete your payment securely.', title: 'Your delivery quotation',
        body: `${hi}<p>Your delivery fee to ${esc(addr(o))} is <b>${money(o.delivery_fee)}</b>.</p>${summary}<p>Use the secure link below to pay for your products and delivery in one payment.</p>`,
        cta: { url: `${siteUrl()}/pay/${encodeURIComponent(o.order_number)}?t=${o.access_token}`, label: `Pay ${money(o.total)}` } }), `${o.delivery_fee}`);
      break;
    case 'ready_pickup': {
      const p = s.pickup_private || {}; const f = s.fulfilment || {}; const h = f.pickup_hours || {};
      customer('ready_for_pickup', `Your order ${o.order_number} is ready for pickup`, L({ title: 'Your order is ready for pickup',
        body: `${hi}<p>Order <b>${esc(o.order_number)}</b> is ready for collection.</p><p><b>Pickup address</b><br>${nl2br(p.address || 'We will share the address with you shortly.')}</p>
        <p><b>Pickup hours</b><br>${esc(h.open || '08:00')} to ${esc(h.close || '18:00')}${f.pickup_days?.length ? ` (${esc(f.pickup_days.join(', '))})` : ''}</p>${p.instructions ? `<p><b>Collection instructions</b><br>${nl2br(p.instructions)}</p>` : ''}<p>Please quote your order number when collecting.</p>`, cta: { url: track(o), label: 'View order' } }));
      break; }
    case 'ready_own_dispatch': {
      const p = s.pickup_private || {}; const r = s.own_rider_private || {};
      customer('ready_for_own_dispatch', `Your order ${o.order_number} is ready for your dispatch rider`, L({ title: 'Ready for your dispatch rider',
        body: `${hi}<p>Order <b>${esc(o.order_number)}</b> is ready for your rider to collect.</p><p><b>Pickup address</b><br>${nl2br(p.address || 'We will share the address with you shortly.')}</p>${r.instructions ? `<p><b>Instructions for your rider</b><br>${nl2br(r.instructions)}</p>` : ''}<p>Your rider should quote order number <b>${esc(o.order_number)}</b>.</p>`, cta: { url: track(o), label: 'View order' } }));
      break; }
    case 'dispatched':
      customer('dispatched', `Your order ${o.order_number} is on its way`, L({ title: 'Your order is on its way',
        body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been dispatched${o.dispatched_at ? ' on ' + new Date(o.dispatched_at).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'long' }) : ''}.</p>${o.courier ? `<p><b>Courier:</b> ${esc(o.courier)}</p>` : ''}${o.tracking_number ? `<p><b>Tracking number:</b> ${esc(o.tracking_number)}</p>` : ''}${o.delivery_notes ? `<p>${nl2br(o.delivery_notes)}</p>` : ''}`, cta: { url: track(o), label: 'Track your order' } }), `${o.tracking_number || ''}`);
      break;
    case 'delivered':
      customer('delivered', `Your order ${o.order_number} was delivered`, L({ title: 'Delivered', body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been delivered. We hope you love it!</p><p>If anything is not right, reply to this email or message us on WhatsApp with your order number.</p>` }));
      break;
    case 'collected':
      customer('collected', `Order ${o.order_number} collected`, L({ title: 'Order collected', body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been collected. Thank you for shopping with Tyrem Beauty.</p>` }));
      break;
    case 'cancelled':
      customer('cancelled', `Order ${o.order_number} cancelled`, L({ title: 'Your order was cancelled', body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been cancelled${extra.reason ? `: ${esc(extra.reason)}` : '.'}</p>${o.amount_paid > o.refunded_total ? '<p>If you have already paid, our team will be in touch about your refund.</p>' : ''}<p>Questions? Contact us using the details below.</p>` }));
      break;
    case 'refund':
      customer('refund', `Refund processed for ${o.order_number}`, L({ title: 'Your refund has been processed', body: `${hi}<p>A refund of <b>${money(extra.amount)}</b> for order <b>${esc(o.order_number)}</b> has been processed. Depending on your bank, it may take a few days to appear.</p>` }), `${o.refunded_total}`);
      break;
  }
  return out;
}

/** Customer + admin emails for an order. kind picks the template. Never throws. */
export async function notifyOrder(orderId, kind, extra = {}) {
  try {
    const { o, items } = await loadOrder(orderId);
    if (!o) return;
    const s = await getSettings(['contact', 'fulfilment', 'pickup_private', 'own_rider_private', 'notifications', 'email_design']);
    for (const m of buildOrderEmails({ kind, o, items, s, extra })) {
      if (m.audience === 'customer') {
        if (!o.email) continue;
        await sendEmail({ to: o.email, template: m.template, subject: m.subject, html: m.html, orderId: o.id, dedupeKey: `${m.template}:${o.id}${m.key ? ':' + m.key : ''}` });
      } else {
        for (const to of await adminRecipients(s)) await sendEmail({ to, template: m.template, subject: m.subject, html: m.html, orderId: o.id, dedupeKey: `${m.template}:${o.id}:${to}${m.key ? ':' + m.key : ''}` });
      }
    }
  } catch (e) { console.error('notifyOrder failed', kind, e); }
}

export function buildLowStockEmail({ low, contact, logoMode, banner = '' }) {
  const list = low.map((v) => `<li>${esc(v.product.name)}${v.name ? ' — ' + esc(v.name) : ''}: <b>${v.available}</b> available${v.available === 0 ? ' (sold out)' : ''}</li>`).join('');
  return {
    subject: `Low stock: ${low.length} item${low.length > 1 ? 's' : ''}`,
    html: layout({ title: 'Low stock alert', body: `<p>These items are at or below their low stock threshold:</p><ul>${list}</ul>`, cta: { url: `${siteUrl()}/admin/inventory`, label: 'Open inventory' }, contact, logoMode, banner }),
  };
}

/** Emails the admin once when stock falls to/below the threshold; re-arms when restocked above it. */
export async function checkLowStock() {
  try {
    const sb = db();
    const { data: vs } = await sb.from('variants').select('id,name,available,stock_on_hand,low_stock_alerted,low_stock_threshold,product:products(name,low_stock_threshold,status)').eq('is_published', true);
    const rows = (vs || []).filter((v) => v.product?.status === 'published');
    const th = (v) => v.low_stock_threshold ?? v.product.low_stock_threshold ?? 5;
    const rearm = rows.filter((v) => v.low_stock_alerted && v.available > th(v)).map((v) => v.id);
    if (rearm.length) await sb.from('variants').update({ low_stock_alerted: false }).in('id', rearm);
    const low = rows.filter((v) => !v.low_stock_alerted && v.available <= th(v));
    if (!low.length) return;
    const s = await getSettings(['contact', 'notifications', 'email_design']);
    const { subject, html } = buildLowStockEmail({ low, contact: s.contact, logoMode: logoModeOf(s) });
    const key = low.map((v) => v.id).sort().join(',').slice(0, 80) + ':' + Date.now();
    for (const to of await adminRecipients(s)) await sendEmail({ to, template: 'admin_low_stock', subject, html, dedupeKey: `low:${to}:${key}` });
    await sb.from('variants').update({ low_stock_alerted: true }).in('id', low.map((v) => v.id));
  } catch (e) { console.error('checkLowStock failed', e); }
}

// ───────────────────────── dashboard test emails (sample data only) ─────────────────────────

export const TEST_TEMPLATES = [
  ['test', 'Simple connection test', 'admin'],
  ['order_confirmation', 'Order confirmation', 'customer'],
  ['delivery_payment_confirmation', 'Delivery payment received', 'customer'],
  ['delivery_quote', 'Delivery quotation and payment link', 'customer'],
  ['ready_for_pickup', 'Ready for pickup', 'customer'],
  ['ready_for_own_dispatch', 'Ready for your dispatch rider', 'customer'],
  ['dispatched', 'Order dispatched', 'customer'],
  ['delivered', 'Order delivered', 'customer'],
  ['collected', 'Order collected', 'customer'],
  ['cancelled', 'Order cancelled', 'customer'],
  ['refund', 'Refund processed', 'customer'],
  ['admin_new_order', 'New paid order', 'admin'],
  ['admin_delivery_paid', 'Delivery payment confirmed', 'admin'],
  ['admin_quote_request', 'Delivery quotation requested', 'admin'],
  ['admin_low_stock', 'Low stock alert', 'admin'],
].map(([id, label, audience]) => ({ id, label, audience }));

const TEST_BANNER = `<div style="background:#FFF6D6;border:1px solid #E6C25A;border-radius:8px;padding:10px 14px;margin:0 0 18px;font-family:${FONT};font-size:13px;line-height:1.5;color:#5A4500;"><b>TEST EMAIL.</b> Sample data only. No real order, payment or stock change exists.</div>`;

/** Every automated email, filled with clearly-fake sample data. Never touches orders, payments or stock; never contains the private pickup address. */
export function sampleEmails({ contact, logoMode = 'embedded', to = 'customer@example.com' } = {}) {
  const o = {
    id: '00000000-0000-0000-0000-000000000000', order_number: 'TB-SAMPLE-0001', access_token: 'sample-token', customer_name: 'Sample Customer', email: to, phone: '0800 000 0000',
    fulfilment_method: 'delivery', ship_house_number: '1', ship_street: 'Sample Street', ship_area: 'Sample Area', ship_city: 'Sample City', ship_state: 'Lagos', ship_landmark: null,
    est_days_min: 1, est_days_max: 2, subtotal: 5000, discount_total: 0, delivery_fee: 1000, total: 6000, amount_paid: 6000, refunded_total: 0,
    courier: 'Sample Courier', tracking_number: 'SAMPLE-123', dispatched_at: new Date().toISOString(), delivery_notes: null, customer_notes: null, needs_attention: false,
  };
  const items = [
    { product_name: 'Sample product', variant_name: 'Sample shade', quantity: 2, unit_price: 1000, unit_price_regular: 1000, line_total: 2000 },
    { product_name: 'Another sample product', variant_name: null, quantity: 1, unit_price: 3000, unit_price_regular: 3000, line_total: 3000 },
  ];
  const s = {
    contact: contact || {}, email_design: { logo_mode: logoMode },
    pickup_private: { address: 'Your private pickup address appears here (not shown in tests).', instructions: 'Your collection instructions appear here.' },
    own_rider_private: { instructions: 'Your instructions for the rider appear here.' },
    fulfilment: { pickup_hours: { open: '08:00', close: '18:00' }, pickup_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  };
  const seen = new Map();
  const add = (m) => { if (!seen.has(m.template)) seen.set(m.template, m); };
  for (const [kind, extra] of [['order_paid', { isQuoteOrder: true }], ['quote_requested', {}], ['quote_payment_request', {}], ['ready_pickup', {}], ['ready_own_dispatch', {}], ['dispatched', {}], ['delivered', {}], ['collected', {}], ['cancelled', { reason: 'sample reason' }], ['refund', { amount: 2000 }]]) {
    for (const m of buildOrderEmails({ kind, o, items, s, extra, banner: TEST_BANNER })) add(m);
  }
  const low = buildLowStockEmail({ low: [{ product: { name: 'Sample product' }, name: 'Sample shade', available: 2 }, { product: { name: 'Another sample product' }, name: null, available: 0 }], contact: s.contact, logoMode, banner: TEST_BANNER });
  add({ template: 'admin_low_stock', ...low });
  add({ template: 'test', subject: 'Tyrem Beauty test email', html: layout({ title: 'It works', body: '<p>This is a test email from your Tyrem Beauty dashboard. Email sending is configured correctly.</p>', contact: s.contact, logoMode, banner: TEST_BANNER }) });
  return TEST_TEMPLATES.filter((t) => seen.has(t.id)).map((t) => ({ ...t, subject: `[TEST] ${seen.get(t.id).subject}`, html: seen.get(t.id).html }));
}

/** Read-only look at how the logo will reach the inbox: the cleaned site address, and whether the website copy answers. */
export async function checkEmailLogo(logoMode) {
  const raw = String(process.env.SITE_URL || '');
  const base = emailSiteUrl();
  const issues = [];
  if (!raw.trim()) issues.push('SITE_URL is not set, so email links point at a local test address.');
  else {
    if (raw !== raw.trim()) issues.push('SITE_URL has spaces or a new line around it (now ignored).');
    if (/^["'`]|["'`]$/.test(raw.trim())) issues.push('SITE_URL is wrapped in quote marks (now ignored).');
    if (!/^https?:\/\//i.test(raw.trim().replace(/^["'`]+/, ''))) issues.push('SITE_URL is missing https:// (added automatically).');
    if (/placeholder|localhost|example\./i.test(base)) issues.push(`SITE_URL points at "${base}", which is not your real site.`);
    if (/^http:\/\//i.test(base)) issues.push('SITE_URL starts with http://. Use https:// so images and links are not blocked.');
  }
  const probe = async (url) => {
    try {
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(7000) });
      const buf = res.status === 200 ? Buffer.from(await res.arrayBuffer()) : null;
      return { url, status: res.status, content_type: res.headers.get('content-type'), bytes: buf ? buf.length : null, redirects_to: res.headers.get('location') || null, is_png: buf ? buf.subarray(1, 4).toString() === 'PNG' : null };
    } catch (e) { return { url, status: null, error: e?.name === 'TimeoutError' ? 'timeout' : 'unreachable' }; }
  };
  return {
    mode: logoMode, site_url_used: base, issues,
    embedded: { bytes: Buffer.from(LOGO_PNG_BASE64, 'base64').length, content_id: LOGO_CID },
    website_copy: await probe(`${base}/email-logo.png`),
    original_logo: await probe(`${base}/logo-black-full.png`),
  };
}
