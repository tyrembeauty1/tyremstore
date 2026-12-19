import { handler, json, rateLimit, clientIp, db, HttpError } from './_lib/util.js';
import { settleReference } from './_lib/payments.js';

export const config = { path: '/api/verify-payment' };

// GET ?reference=...&order=...&t=... — confirms a payment with Paystack's server API. The browser callback alone never marks anything paid.
export default handler(async (req, ctx) => {
  const u = new URL(req.url);
  const reference = u.searchParams.get('reference') || '', order = u.searchParams.get('order') || '', t = u.searchParams.get('t') || '';
  await rateLimit(`verify:${clientIp(req, ctx)}`, 40, 600);
  const { data: o } = await db().from('orders').select('id,access_token').eq('order_number', order).maybeSingle();
  if (!o || o.access_token !== t) throw new HttpError(404, 'Order not found.');
  const { data: p } = await db().from('payments').select('order_id').eq('reference', reference).maybeSingle();
  if (!p || p.order_id !== o.id) throw new HttpError(404, 'Payment not found.');
  return json({ state: (await settleReference(reference)).state });
});
