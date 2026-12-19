import { db, getSettings, siteUrl } from './util.js';

export const money = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');

const PINK = '#FCC7CD', BLUSH = '#FFF0F2', ROSE = '#C84D78', INK = '#111111';

export function layout({ preheader = '', title, body, cta, contact }) {
  const c = contact || {};
  const logo = `${siteUrl()}/logo-black-full.png`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:${BLUSH};font-family:'DM Sans',Helvetica,Arial,sans-serif;color:${INK};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BLUSH};padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFAFA;border-radius:16px;overflow:hidden;">
<tr><td style="background:${PINK};padding:28px 24px;text-align:center;"><img src="${logo}" alt="Tyrem Beauty" width="120" style="display:inline-block;height:auto;border:0;"></td></tr>
<tr><td style="padding:32px 28px 8px;">
<h1 style="font-family:'Cormorant Garamond',Georgia,serif;font-weight:600;font-size:28px;line-height:1.2;margin:0 0 16px;color:${INK};">${esc(title)}</h1>
<div style="font-size:15px;line-height:1.6;color:#222;">${body}</div>
${cta ? `<p style="margin:28px 0 8px;"><a href="${esc(cta.url)}" style="background:${ROSE};color:#ffffff;text-decoration:none;padding:14px 26px;border-radius:999px;font-weight:600;font-size:15px;display:inline-block;">${esc(cta.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:24px 28px 32px;font-size:13px;line-height:1.6;color:#555;border-top:1px solid ${PINK};">
Need help? Email <a href="mailto:${esc(c.email || 'hello@tyrembeauty.com.ng')}" style="color:${ROSE};">${esc(c.email || 'hello@tyrembeauty.com.ng')}</a>
${c.whatsapp_link ? ` or WhatsApp <a href="${esc(c.whatsapp_link)}" style="color:${ROSE};">${esc(c.whatsapp || '')}</a>` : ''}.
${c.instagram_handle ? `<br>Instagram ${esc(c.instagram_handle)}` : ''}
</td></tr></table></td></tr></table></body></html>`;
}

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
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || 'Tyrem Beauty <hello@tyrembeauty.com.ng>', to: [log.to_email], subject: log.subject, html: log.html }),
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

/** Customer + admin emails for an order. kind picks the template. Never throws. */
export async function notifyOrder(orderId, kind, extra = {}) {
  try {
    const { o, items } = await loadOrder(orderId);
    if (!o) return;
    const s = await getSettings(['contact', 'fulfilment', 'pickup_private', 'own_rider_private', 'notifications']);
    const contact = s.contact || {};
    const L = (p) => layout({ ...p, contact });
    const summary = itemsTable(items) + totalsTable(o);
    const adminLink = { url: `${siteUrl()}/admin/orders/${o.id}`, label: 'Open order in dashboard' };
    const customer = async (template, subject, html, key) => {
      if (!o.email) return;
      return sendEmail({ to: o.email, template, subject, html, orderId: o.id, dedupeKey: `${template}:${o.id}${key ? ':' + key : ''}` });
    };
    const admin = async (template, subject, html, key) => {
      for (const to of await adminRecipients(s)) await sendEmail({ to, template, subject, html, orderId: o.id, dedupeKey: `${template}:${o.id}:${to}${key ? ':' + key : ''}` });
    };
    const hi = `<p>Hi ${esc(o.customer_name.split(' ')[0])},</p>`;
    const fulfilmentBlock = o.fulfilment_method === 'delivery'
      ? `<p><b>Delivering to:</b><br>${esc(addr(o))}<br>Estimated: ${o.est_days_min && o.est_days_max ? `${o.est_days_min} to ${o.est_days_max} working days` : 'we will confirm'}</p>`
      : o.fulfilment_method === 'pickup' ? `<p><b>Self pickup:</b> free. We will email you when your order is ready, with the pickup address.</p>`
      : `<p><b>Your own dispatch rider:</b> no delivery fee. We will email you collection instructions when your order is ready.</p>`;

    switch (kind) {
      case 'order_paid':
        await customer('order_confirmation', `Order ${o.order_number} confirmed — thank you`, L({ preheader: 'We have received your payment.', title: 'Thank you for your order',
          body: `${hi}<p>We have received your payment for order <b>${esc(o.order_number)}</b>.</p>${summary}${fulfilmentBlock}`, cta: { url: track(o), label: 'Track your order' } }));
        if (extra.isQuoteOrder) await customer('delivery_payment_confirmation', `Delivery payment received for ${o.order_number}`, L({ title: 'Delivery payment received',
          body: `${hi}<p>Your payment, including the confirmed delivery fee of ${money(o.delivery_fee)}, has been received for order <b>${esc(o.order_number)}</b>.</p>`, cta: { url: track(o), label: 'Track your order' } }));
        await admin('admin_new_order', `New paid order ${o.order_number} — ${money(o.total)}`, L({ title: 'New paid website order',
          body: `<p><b>${esc(o.order_number)}</b> from ${esc(o.customer_name)} (${esc(o.email)}, ${esc(o.phone)})</p>${summary}<p>Fulfilment: ${esc(o.fulfilment_method)}${o.fulfilment_method === 'delivery' ? '<br>' + esc(addr(o)) : ''}</p>${o.customer_notes ? `<p>Customer note: ${esc(o.customer_notes)}</p>` : ''}${o.needs_attention ? `<p style="color:#b00020;"><b>Needs attention:</b> ${esc(o.attention_reason)}</p>` : ''}`, cta: adminLink }));
        if (extra.isQuoteOrder) await admin('admin_delivery_paid', `Delivery payment confirmed — ${o.order_number}`, L({ title: 'Delivery payment confirmed', body: `<p>${esc(o.customer_name)} has paid ${money(o.total)} (delivery ${money(o.delivery_fee)}) for <b>${esc(o.order_number)}</b>.</p>`, cta: adminLink }));
        break;
      case 'quote_requested':
        await admin('admin_quote_request', `Delivery quotation requested — ${o.order_number}`, L({ title: 'Delivery quotation requested',
          body: `<p>${esc(o.customer_name)} (${esc(o.email)}, ${esc(o.phone)}) needs a delivery fee for <b>${esc(o.order_number)}</b>.</p><p>${esc(addr(o))}</p>${summary}<p>Enter the delivery fee on the order to send them a secure payment link.</p>`, cta: adminLink }));
        break;
      case 'quote_payment_request':
        await customer('delivery_quote', `Your delivery quotation for ${o.order_number}`, L({ preheader: 'Complete your payment securely.', title: 'Your delivery quotation',
          body: `${hi}<p>Your delivery fee to ${esc(addr(o))} is <b>${money(o.delivery_fee)}</b>.</p>${summary}<p>Use the secure link below to pay for your products and delivery in one payment.</p>`,
          cta: { url: `${siteUrl()}/pay/${encodeURIComponent(o.order_number)}?t=${o.access_token}`, label: `Pay ${money(o.total)}` } }), `${o.delivery_fee}`);
        break;
      case 'ready_pickup': {
        const p = s.pickup_private || {}; const f = s.fulfilment || {}; const h = f.pickup_hours || {};
        await customer('ready_for_pickup', `Your order ${o.order_number} is ready for pickup`, L({ title: 'Your order is ready for pickup',
          body: `${hi}<p>Order <b>${esc(o.order_number)}</b> is ready for collection.</p><p><b>Pickup address</b><br>${nl2br(p.address || 'We will share the address with you shortly.')}</p>
          <p><b>Pickup hours</b><br>${esc(h.open || '08:00')} to ${esc(h.close || '18:00')}${f.pickup_days?.length ? ` (${esc(f.pickup_days.join(', '))})` : ''}</p>${p.instructions ? `<p><b>Collection instructions</b><br>${nl2br(p.instructions)}</p>` : ''}<p>Please quote your order number when collecting.</p>`, cta: { url: track(o), label: 'View order' } }));
        break; }
      case 'ready_own_dispatch': {
        const p = s.pickup_private || {}; const r = s.own_rider_private || {};
        await customer('ready_for_own_dispatch', `Your order ${o.order_number} is ready for your dispatch rider`, L({ title: 'Ready for your dispatch rider',
          body: `${hi}<p>Order <b>${esc(o.order_number)}</b> is ready for your rider to collect.</p><p><b>Pickup address</b><br>${nl2br(p.address || 'We will share the address with you shortly.')}</p>${r.instructions ? `<p><b>Instructions for your rider</b><br>${nl2br(r.instructions)}</p>` : ''}<p>Your rider should quote order number <b>${esc(o.order_number)}</b>.</p>`, cta: { url: track(o), label: 'View order' } }));
        break; }
      case 'dispatched':
        await customer('dispatched', `Your order ${o.order_number} is on its way`, L({ title: 'Your order is on its way',
          body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been dispatched${o.dispatched_at ? ' on ' + new Date(o.dispatched_at).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'long' }) : ''}.</p>${o.courier ? `<p><b>Courier:</b> ${esc(o.courier)}</p>` : ''}${o.tracking_number ? `<p><b>Tracking number:</b> ${esc(o.tracking_number)}</p>` : ''}${o.delivery_notes ? `<p>${nl2br(o.delivery_notes)}</p>` : ''}`, cta: { url: track(o), label: 'Track your order' } }), `${o.tracking_number || ''}`);
        break;
      case 'delivered':
        await customer('delivered', `Your order ${o.order_number} was delivered`, L({ title: 'Delivered', body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been delivered. We hope you love it!</p><p>If anything is not right, reply to this email or message us on WhatsApp with your order number.</p>` }));
        break;
      case 'collected':
        await customer('collected', `Order ${o.order_number} collected`, L({ title: 'Order collected', body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been collected. Thank you for shopping with Tyrem Beauty.</p>` }));
        break;
      case 'cancelled':
        await customer('cancelled', `Order ${o.order_number} cancelled`, L({ title: 'Your order was cancelled', body: `${hi}<p>Order <b>${esc(o.order_number)}</b> has been cancelled${extra.reason ? `: ${esc(extra.reason)}` : '.'}</p>${o.amount_paid > o.refunded_total ? '<p>If you have already paid, our team will be in touch about your refund.</p>' : ''}<p>Questions? Contact us using the details below.</p>` }));
        break;
      case 'refund':
        await customer('refund', `Refund processed for ${o.order_number}`, L({ title: 'Your refund has been processed', body: `${hi}<p>A refund of <b>${money(extra.amount)}</b> for order <b>${esc(o.order_number)}</b> has been processed. Depending on your bank, it may take a few days to appear.</p>` }), `${o.refunded_total}`);
        break;
    }
  } catch (e) { console.error('notifyOrder failed', kind, e); }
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
    const s = await getSettings(['contact', 'notifications']);
    const list = low.map((v) => `<li>${esc(v.product.name)}${v.name ? ' — ' + esc(v.name) : ''}: <b>${v.available}</b> available${v.available === 0 ? ' (sold out)' : ''}</li>`).join('');
    const html = layout({ title: 'Low stock alert', body: `<p>These items are at or below their low stock threshold:</p><ul>${list}</ul>`, cta: { url: `${siteUrl()}/admin/inventory`, label: 'Open inventory' }, contact: s.contact });
    const key = low.map((v) => v.id).sort().join(',').slice(0, 80) + ':' + Date.now();
    for (const to of await adminRecipients(s)) await sendEmail({ to, template: 'admin_low_stock', subject: `Low stock: ${low.length} item${low.length > 1 ? 's' : ''}`, html, dedupeKey: `low:${to}:${key}` });
    await sb.from('variants').update({ low_stock_alerted: true }).in('id', low.map((v) => v.id));
  } catch (e) { console.error('checkLowStock failed', e); }
}
