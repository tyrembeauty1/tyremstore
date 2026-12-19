import { handler, json, body, rateLimit, clientIp, db, HttpError } from './_lib/util.js';
import { releaseExpired, startPayment } from './_lib/orders.js';

export const config = { path: '/api/pay-order' };

// POST { order_number, token } — (re)starts payment for an existing order: retry after an abandoned
// payment, or the secure payment link sent after a delivery quotation.
export default handler(async (req, ctx) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  await rateLimit(`payorder:${clientIp(req, ctx)}`, 15, 600);
  const b = await body(req);
  const { data: o } = await db().from('orders').select('*').eq('order_number', String(b.order_number || '')).maybeSingle();
  if (!o || !b.token || o.access_token !== b.token) throw new HttpError(404, 'Order not found.');
  if (o.payment_status === 'paid') throw new HttpError(409, 'This order has already been paid.');
  if (o.fulfilment_status === 'cancelled') throw new HttpError(409, 'This order was cancelled.');
  if (o.delivery_quote_status === 'requested') throw new HttpError(409, 'We are still preparing your delivery quotation. We will email you a payment link.');
  if (o.total <= 0) throw new HttpError(400, 'Nothing to pay.');
  await releaseExpired();
  return json(await startPayment(o, o.delivery_quote_status === 'quoted' ? 'delivery_quote' : 'order'));
});
