import { handler, json, body, requireAdmin, db, HttpError, rateLimit, validEmail, clean, getSettings } from './_lib/util.js';
import { notifyOrder, checkLowStock, deliver, sendEmail, sampleEmails, previewHtml, checkEmailLogo, logoModeOf, TEST_TEMPLATES } from './_lib/email.js';

export const config = { path: '/api/admin-action' };

const FRIENDLY = {
  INSUFFICIENT_STOCK: 'Not enough stock for one of the items.', ALREADY_CANCELLED: 'This order is already cancelled.', ORDER_CANCELLED: 'This order is cancelled.',
  EXCEEDS_BALANCE: 'That payment is more than the outstanding balance.', REFUND_EXCEEDS_AMOUNT_PAID: 'Refunds cannot exceed the amount the customer paid.',
  RESTOCK_EXCEEDS_PURCHASED: 'You cannot restock more units than were purchased.', STOCK_CANNOT_GO_BELOW_RESERVED_OR_ZERO: 'Stock cannot go below zero or below units currently reserved by open checkouts.',
  REASON_REQUIRED: 'Please give a reason for the adjustment.', ONLY_MANUAL_SALES: 'This can only be done for manual sales.', TOTAL_BELOW_AMOUNT_PAID: 'The new total would be less than the amount already received.',
  NO_ITEMS: 'Add at least one item.', CUSTOMER_NAME_REQUIRED: 'Enter the customer name.', INVALID_AMOUNT: 'Enter a valid amount.', INVALID_ITEM: 'One of the items is invalid.',
  DISCOUNT_EXCEEDS_SUBTOTAL: 'The discount is larger than the subtotal.', INVALID_AMOUNT_RECEIVED: 'Amount received cannot be negative or more than the total.',
};
const rpc = async (fn, args) => {
  const { data, error } = await db().rpc(fn, args);
  if (error) { const key = Object.keys(FRIENDLY).find((k) => String(error.message).includes(k)); if (key) throw new HttpError(400, FRIENDLY[key]); console.error(fn, error); throw new HttpError(500, 'The action could not be completed.'); }
  return data;
};
const getOrder = async (id) => { const { data } = await db().from('orders').select('*').eq('id', id).single(); if (!data) throw new HttpError(404, 'Order not found.'); return data; };
const int = (v, name) => { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `${name} must be a valid amount.`); return n; };

const NOTIFY = { ready_for_pickup: 'ready_pickup', ready_for_own_dispatch: 'ready_own_dispatch', dispatched: 'dispatched', delivered: 'delivered', collected: 'collected' };
const MESSAGES = { preparing: 'We are preparing your order.', ready_for_pickup: 'Your order is ready for pickup.', ready_for_own_dispatch: 'Your order is ready for your dispatch rider.',
  dispatched: 'Your order has been dispatched.', delivered: 'Your order has been delivered.', collected: 'Your order has been collected.', payment_confirmed: 'Payment confirmed.' };
const ALLOWED_FOR = { ready_for_pickup: ['pickup'], ready_for_own_dispatch: ['own_rider'], dispatched: ['delivery'], delivered: ['delivery'], collected: ['pickup', 'own_rider'] };

const actions = {
  async set_fulfilment(b, admin) {
    const o = await getOrder(b.order_id);
    const status = b.status;
    if (!MESSAGES[status]) throw new HttpError(400, 'Invalid status.');
    if (['cancelled', 'refunded'].includes(o.fulfilment_status)) throw new HttpError(400, 'This order is closed.');
    if (!o.is_manual && !['paid', 'partially_refunded'].includes(o.payment_status)) throw new HttpError(400, 'Wait for payment to be confirmed before fulfilling this order.');
    if (ALLOWED_FOR[status] && !ALLOWED_FOR[status].includes(o.fulfilment_method)) throw new HttpError(400, `"${status.replace(/_/g, ' ')}" does not apply to this fulfilment method.`);
    const patch = { fulfilment_status: status };
    if (status === 'dispatched') {
      patch.courier = clean(b.courier, 120) || o.courier; patch.tracking_number = clean(b.tracking_number, 120) || o.tracking_number;
      patch.dispatched_at = b.dispatched_at || new Date().toISOString();
    }
    if (b.delivery_notes !== undefined) patch.delivery_notes = clean(b.delivery_notes, 500) || null;
    await db().from('orders').update(patch).eq('id', o.id);
    await rpc('add_order_event', { p_order: o.id, p_type: 'status', p_message: MESSAGES[status], p_public: true, p_actor: admin.email });
    if (NOTIFY[status] && !o.is_manual) await notifyOrder(o.id, NOTIFY[status]);
    else if (NOTIFY[status] && o.is_manual && o.email) await notifyOrder(o.id, NOTIFY[status]);
    return { ok: true };
  },

  async update_order(b, admin) {
    const o = await getOrder(b.order_id);
    const f = b.fields || {}, patch = {};
    for (const k of ['internal_notes', 'delivery_notes', 'courier', 'tracking_number']) if (f[k] !== undefined) patch[k] = clean(f[k], 1000) || null;
    if (o.is_manual) {
      if (f.customer_name !== undefined) patch.customer_name = clean(f.customer_name, 120) || o.customer_name;
      if (f.email !== undefined) { const e = clean(f.email, 200).toLowerCase(); if (e && !validEmail(e)) throw new HttpError(400, 'Invalid email.'); patch.email = e || null; }
      if (f.phone !== undefined) patch.phone = clean(f.phone, 25) || null;
      if (f.customer_notes !== undefined) patch.customer_notes = clean(f.customer_notes, 500) || null;
      if (f.channel !== undefined) { if (!['whatsapp', 'instagram', 'tiktok', 'physical', 'other'].includes(f.channel)) throw new HttpError(400, 'Invalid channel.'); patch.channel = f.channel; }
      if (f.sale_date) patch.sale_date = new Date(f.sale_date).toISOString();
    }
    if (!Object.keys(patch).length) return { ok: true };
    await db().from('orders').update(patch).eq('id', o.id);
    await rpc('add_order_event', { p_order: o.id, p_type: 'edited', p_message: `Updated: ${Object.keys(patch).join(', ')}`, p_public: false, p_actor: admin.email });
    return { ok: true };
  },

  async dismiss_attention(b, admin) {
    await db().from('orders').update({ needs_attention: false }).eq('id', b.order_id);
    await rpc('add_order_event', { p_order: b.order_id, p_type: 'attention_cleared', p_message: 'Attention flag cleared.', p_public: false, p_actor: admin.email });
    return { ok: true };
  },

  async set_delivery_quote(b, admin) {
    const o = await getOrder(b.order_id);
    if (!['requested', 'quoted'].includes(o.delivery_quote_status) || o.payment_status === 'paid') throw new HttpError(400, 'This order is not awaiting a delivery quotation.');
    const fee = int(b.fee, 'Delivery fee');
    const total = o.subtotal - o.discount_total + fee;
    if (total <= 0) throw new HttpError(400, 'Total must be greater than zero.');
    await db().from('orders').update({ delivery_fee: fee, total, delivery_quote_status: 'quoted', fulfilment_status: 'awaiting_delivery_payment', payment_method: 'Paystack' }).eq('id', o.id);
    await rpc('add_order_event', { p_order: o.id, p_type: 'quote', p_message: `Delivery fee confirmed: ₦${fee}. Payment request sent.`, p_public: true, p_actor: admin.email });
    await notifyOrder(o.id, 'quote_payment_request');
    return { ok: true, total };
  },

  async cancel_order(b, admin) {
    const reason = clean(b.reason, 300);
    const r = await rpc('admin_cancel_order', { p_order_id: b.order_id, p_reason: reason, p_restock: b.restock !== false, p_actor: admin.email });
    await notifyOrder(b.order_id, 'cancelled', { reason });
    await checkLowStock();
    return r;
  },

  async record_refund(b, admin) {
    const amount = int(b.amount, 'Refund amount');
    const r = await rpc('admin_record_refund', { p_order_id: b.order_id, p_amount: amount, p_reason: clean(b.reason, 300), p_restock: b.restock || [], p_actor: admin.email });
    await notifyOrder(b.order_id, 'refund', { amount });
    return r;
  },

  async adjust_stock(b, admin) {
    const r = await rpc('admin_adjust_stock', { p_variant_id: b.variant_id, p_delta: Math.round(Number(b.delta)), p_kind: b.kind, p_reason: clean(b.reason, 300), p_actor: admin.email });
    await checkLowStock();
    return r;
  },

  async manual_sale(b, admin) {
    const s = b.sale || {};
    const r = await rpc('admin_create_manual_sale', { p: { ...s, customer_name: clean(s.customer_name, 120), notes: clean(s.notes, 500), address: clean(s.address, 300) }, p_actor: admin.email });
    await checkLowStock();
    return r;
  },

  async manual_payment(b, admin) {
    return rpc('admin_add_payment', { p_order_id: b.order_id, p_amount: int(b.amount, 'Amount'), p_method: clean(b.method, 40) || null, p_note: clean(b.note, 200) || null, p_actor: admin.email });
  },

  async edit_manual_amounts(b, admin) {
    await rpc('admin_edit_manual_amounts', { p_order_id: b.order_id, p_discount: int(b.discount, 'Discount'), p_delivery_fee: int(b.delivery_fee, 'Delivery fee'), p_actor: admin.email });
    return { ok: true };
  },

  async retry_email(b) {
    const { data: log } = await db().from('email_log').select('id,status').eq('id', b.log_id).single();
    if (!log || log.status !== 'failed') throw new HttpError(400, 'Only failed emails can be retried.');
    const r = await deliver(log.id);
    if (r.error) throw new HttpError(502, `Still failing: ${r.error}`);
    return { ok: true };
  },

  /** Sends ONE automated email design, filled with clearly-fake sample data, to the chosen address. Creates no order, payment or stock change. */
  async test_email(b, admin) {
    const to = clean(b.to || admin.email, 200);
    if (!validEmail(to)) throw new HttpError(400, 'Enter a valid email address.');
    await rateLimit(`testmail:${admin.id}`, 20, 600);
    const s = await getSettings(['contact', 'email_design']);
    const pick = sampleEmails({ contact: s.contact, logoMode: logoModeOf(s) }).find((x) => x.id === (b.template || 'test'));
    if (!pick) throw new HttpError(400, 'Unknown email template.');
    const r = await sendEmail({ to, template: `test_${pick.id}`, subject: pick.subject, html: pick.html, dedupeKey: `test:${pick.id}:${Date.now()}` });
    if (r.error) throw new HttpError(502, `Email failed: ${r.error}`);
    return { ok: true, template: pick.id };
  },

  async email_templates() { return { templates: TEST_TEMPLATES }; },

  /** Shows an email design in the dashboard without sending anything. */
  async preview_email(b) {
    const s = await getSettings(['contact', 'email_design']);
    const pick = sampleEmails({ contact: s.contact, logoMode: logoModeOf(s) }).find((x) => x.id === (b.template || 'test'));
    if (!pick) throw new HttpError(400, 'Unknown email template.');
    return { subject: pick.subject, html: previewHtml(pick.html) };
  },

  /** Read-only: which address the logo comes from and whether the website copy answers. */
  async email_logo_check() {
    const s = await getSettings(['email_design']);
    return { check: await checkEmailLogo(logoModeOf(s)) };
  },
};

export default handler(async (req, ctx) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const admin = await requireAdmin(req);
  await rateLimit(`admin:${admin.id}`, 300, 600);
  const b = await body(req);
  const fn = actions[b.action];
  if (!fn) throw new HttpError(400, 'Unknown action.');
  const result = await fn(b, admin);
  if (!['retry_email', 'test_email', 'dismiss_attention', 'email_templates', 'preview_email', 'email_logo_check'].includes(b.action)) {
    await db().from('audit_log').insert({ actor_id: admin.id, actor_email: admin.email, action: b.action, entity: 'order_or_stock', entity_id: b.order_id || b.variant_id || result?.order_id || null,
      details: JSON.parse(JSON.stringify({ ...b, action: undefined })) });
  }
  return json({ ok: true, ...(result || {}) });
});
