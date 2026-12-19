import { handler, json, body, rateLimit, clientIp, db, HttpError } from './_lib/util.js';
import { publicOrderView } from './_lib/orders.js';

export const config = { path: '/api/track-order' };

// POST { order_number, email }. Same generic error for "no such order" and "wrong email" so order numbers cannot be probed.
export default handler(async (req, ctx) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const b = await body(req);
  const no = String(b.order_number || '').trim().toUpperCase().slice(0, 30), email = String(b.email || '').trim().toLowerCase().slice(0, 200);
  await rateLimit(`track:ip:${clientIp(req, ctx)}`, 15, 900);
  await rateLimit(`track:order:${no}`, 10, 900);
  const { data: o } = await db().from('orders').select('*').eq('order_number', no).maybeSingle();
  if (!o || !o.email || o.email.toLowerCase() !== email) throw new HttpError(404, 'We could not find an order matching those details.');
  const view = await publicOrderView(o);
  delete view.ship_state;
  return json({ order: view });
});
