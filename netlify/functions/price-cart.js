import { handler, json, body, rateLimit, clientIp, getSettings, HttpError } from './_lib/util.js';
import { loadCart, applyCode, deliveryFor } from './_lib/cart.js';

export const config = { path: '/api/price-cart' };

// Authoritative cart pricing for the checkout page: sale prices, discount code, delivery fee/timeline.
export default handler(async (req, ctx) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  await rateLimit(`price:${clientIp(req, ctx)}`, 120, 600);
  const b = await body(req);
  const s = await getSettings(['fulfilment', 'store_status']);
  const cart = await loadCart(b.items);

  let code = null, codeDiscount = 0, codeError = null;
  try { ({ code, discount: codeDiscount } = await applyCode(b.code, cart)); }
  catch (e) { if (e instanceof HttpError && e.extra?.code === 'discount_code') codeError = e.message; else throw e; }

  const f = b.fulfilment || {};
  let delivery = null;
  if (f.method === 'delivery' && f.state) delivery = await deliveryFor(f, { ...cart, subtotal: cart.subtotal - codeDiscount }, s.fulfilment || {});
  const fee = delivery?.status === 'ok' ? delivery.fee : 0;

  return json({
    lines: cart.lines.map((l) => ({ variant_id: l.variant.id, product_name: l.product.name, variant_name: l.variant.name, quantity: l.quantity, unit_regular: l.unit_regular, unit_price: l.unit_price, line_total: l.line_total, onSale: l.onSale, promoName: l.promoName })),
    regular: cart.regular, saleDiscount: cart.saleDiscount, subtotal: cart.subtotal, code, codeDiscount, codeError,
    delivery, deliveryFee: fee, total: cart.subtotal - codeDiscount + fee,
    storeClosed: !!s.store_status?.closed, storeMessage: s.store_status?.message || '',
  });
});
