import { handler, json, body, rateLimit, clientIp, getSettings, db, HttpError, validEmail, validPhone, clean, siteUrl, randomRef } from './_lib/util.js';
import { loadCart, applyCode, deliveryFor, validateAddress } from './_lib/cart.js';
import { initializeTransaction } from './_lib/paystack.js';
import { notifyOrder } from './_lib/email.js';
import { releaseExpired, startPayment } from './_lib/orders.js';

export const config = { path: '/api/checkout' };

/**
 * Creates the order from server-validated prices, reserves stock, and either
 *  (a) initialises a Paystack payment (returns authorization_url), or
 *  (b) records a delivery quotation request when no delivery rate is configured.
 * Nothing is trusted from the browser except item ids/quantities and customer details.
 */
export default handler(async (req, ctx) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const ip = clientIp(req, ctx);
  await rateLimit(`checkout:${ip}`, 12, 600);
  const b = await body(req);

  const c = b.customer || {}, f = b.fulfilment || {}, a = f.address || {};
  const name = clean(c.name, 120), email = clean(c.email, 200).toLowerCase(), phone = clean(c.phone, 25);
  if (name.length < 2) throw new HttpError(400, 'Please enter your full name.');
  if (!validEmail(email)) throw new HttpError(400, 'Please enter a valid email address.');
  if (!validPhone(phone)) throw new HttpError(400, 'Please enter a valid phone number.');
  if (!['delivery', 'pickup', 'own_rider'].includes(f.method)) throw new HttpError(400, 'Please choose how you would like to receive your order.');

  const s = await getSettings(['fulfilment', 'store_status']);
  const ful = s.fulfilment || {};
  if (s.store_status?.closed) throw new HttpError(403, s.store_status.message || 'The store is temporarily closed. Please check back soon.');
  if (f.method === 'pickup' && ful.pickup_enabled === false) throw new HttpError(400, 'Self pickup is currently unavailable.');
  if (f.method === 'own_rider' && ful.own_rider_enabled === false) throw new HttpError(400, 'Customer-arranged dispatch is currently unavailable.');

  await releaseExpired();
  const cart = await loadCart(b.items);
  const { code, discount } = await applyCode(b.code, cart);

  let ship = {}, delivery = null, fee = 0, quote = false;
  if (f.method === 'delivery') {
    const state = validateAddress(a);
    const city = clean(a.city, 80), street = clean(a.street, 200);
    if (!city || !street) throw new HttpError(400, 'Please enter your city or town and street address.');
    ship = { ship_state: state, ship_city: city, ship_area: clean(a.area, 80) || null, ship_street: street, ship_house_number: clean(a.house_number, 40) || null,
             ship_landmark: clean(a.landmark, 120) || null, recipient_phone: clean(a.recipient_phone, 25) || phone };
    if (!validPhone(ship.recipient_phone)) throw new HttpError(400, 'Please enter a valid recipient phone number.');
    delivery = await deliveryFor({ state, city, area: ship.ship_area }, { ...cart, subtotal: cart.subtotal - discount }, ful);
    if (delivery.status === 'unavailable') throw new HttpError(400, delivery.reason);
    if (delivery.status === 'ok') fee = delivery.fee; else quote = true;
  }
  const total = cart.subtotal - discount + fee;
  if (!quote && total <= 0) throw new HttpError(400, 'Order total must be greater than zero.');

  const sb = db();
  const { data: order, error } = await sb.from('orders').insert({
    channel: 'website', customer_name: name, email, phone, fulfilment_method: f.method, ...ship,
    est_days_min: delivery?.minDays ?? null, est_days_max: delivery?.maxDays ?? null,
    items_regular_total: cart.regular, sale_discount_total: cart.saleDiscount, subtotal: cart.subtotal,
    code, code_discount_total: discount, discount_total: discount, delivery_fee: fee, total,
    payment_status: 'pending', payment_method: quote ? null : 'Paystack',
    fulfilment_status: quote ? 'awaiting_delivery_quotation' : 'awaiting_payment',
    delivery_quote_status: quote ? 'requested' : 'none', customer_notes: clean(c.notes, 500) || null,
  }).select('id,order_number,access_token').single();
  if (error) { console.error(error); throw new HttpError(500, 'Could not create your order. Please try again.'); }

  const { error: ie } = await sb.from('order_items').insert(cart.lines.map((l) => ({
    order_id: order.id, product_id: l.product.id, variant_id: l.variant.id, product_name: l.product.name, variant_name: l.variant.name,
    unit_price_regular: l.unit_regular, unit_price: l.unit_price, quantity: l.quantity, line_total: l.line_total, promotion_name: l.promoName || null })));
  if (ie) { await sb.from('orders').delete().eq('id', order.id); console.error(ie); throw new HttpError(500, 'Could not create your order. Please try again.'); }

  await sb.rpc('add_order_event', { p_order: order.id, p_type: 'created', p_message: quote ? 'Delivery quotation requested.' : 'Order created; awaiting payment.', p_public: true, p_actor: 'customer' });

  if (quote) {                      // no stock reserved and no payment until the admin confirms the delivery fee
    await notifyOrder(order.id, 'quote_requested');
    return json({ quote_requested: true, order_number: order.order_number, access_token: order.access_token });
  }
  const out = await startPayment(order, 'order');
  return json({ ...out, order_number: order.order_number, access_token: order.access_token });
});
