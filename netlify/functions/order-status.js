import { handler, json, rateLimit, clientIp, db, HttpError } from './_lib/util.js';
import { publicOrderView } from './_lib/orders.js';
import { settleReference } from './_lib/payments.js';

export const config = { path: '/api/order-status' };

// GET ?order=TB-1001&t=<access token>[&reference=...]  — used by the confirmation page and the pay-by-link page.
// When a reference is supplied the payment is verified with Paystack server-side first.
export default handler(async (req, ctx) => {
  const u = new URL(req.url);
  const order = u.searchParams.get('order') || '', t = u.searchParams.get('t') || '', reference = u.searchParams.get('reference');
  await rateLimit(`ostatus:${clientIp(req, ctx)}`, 60, 600);
  const { data: o } = await db().from('orders').select('*').eq('order_number', order).maybeSingle();
  if (!o || !t || o.access_token !== t) throw new HttpError(404, 'Order not found.');
  let verification = null;
  if (reference) {
    const { data: p } = await db().from('payments').select('order_id').eq('reference', reference).maybeSingle();
    if (p?.order_id === o.id) verification = (await settleReference(reference)).state;
  }
  const { data: fresh } = await db().from('orders').select('*').eq('id', o.id).single();
  return json({ order: await publicOrderView(fresh), verification });
});
