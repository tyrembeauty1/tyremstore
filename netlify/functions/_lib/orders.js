import { db, HttpError, siteUrl, randomRef } from './util.js';
import { initializeTransaction } from './paystack.js';

export async function releaseExpired() {
  const { error } = await db().rpc('release_expired_reservations');
  if (error) console.error('release_expired_reservations', error);
}

/** Reserves stock (atomically) then opens a Paystack transaction for the order's current total. */
export async function startPayment(order, kind = 'order') {
  const sb = db();
  const { data: o } = await sb.from('orders').select('id,order_number,access_token,email,total,payment_status,fulfilment_status').eq('id', order.id).single();
  const { error: re } = await sb.rpc('reserve_order_stock', { p_order_id: o.id, p_minutes: 30 });
  if (re) {
    if (String(re.message).startsWith('INSUFFICIENT_STOCK')) {
      if (o.payment_status === 'pending' && o.fulfilment_status === 'awaiting_payment') await sb.from('orders').update({ payment_status: 'failed' }).eq('id', o.id);
      throw new HttpError(409, 'Sorry, one of the items in your bag just sold out or is no longer available in that quantity. Please review your bag.', { code: 'stock' });
    }
    console.error(re); throw new HttpError(500, 'Could not reserve your items. Please try again.');
  }
  const reference = `${o.order_number}-${randomRef()}`;
  const { error: pe } = await sb.from('payments').insert({ order_id: o.id, reference, amount: o.total, currency: 'NGN', provider: 'paystack', status: 'pending' });
  if (pe) { await sb.rpc('release_order_stock', { p_order_id: o.id }); throw new HttpError(500, 'Could not start your payment. Please try again.'); }
  try {
    const tx = await initializeTransaction({
      email: o.email, amountNaira: o.total, reference,
      callbackUrl: `${siteUrl()}/order/confirmation?order=${encodeURIComponent(o.order_number)}&t=${o.access_token}`,
      metadata: { order_number: o.order_number, order_id: o.id, kind },
    }, { order_number: o.order_number });
    if (!tx?.data?.authorization_url) {
      console.error('[payment-start-failed]', JSON.stringify({ order_number: o.order_number, code: 'PAYSTACK_NO_AUTH_URL' }));
      throw new HttpError(502, 'We could not start your payment right now. You have not been charged. Please try again in a few minutes, or contact us.', { code: 'PAYSTACK_NO_AUTH_URL' });
    }
    return { authorization_url: tx.data.authorization_url, reference };
  } catch (e) {
    // Payment never started: mark it failed and put the reserved stock back (no money was taken).
    console.error('[payment-start-failed]', JSON.stringify({ order_number: o.order_number, code: e?.extra?.code || 'UNEXPECTED', http_status: e?.status }));
    await sb.from('payments').update({ status: 'failed' }).eq('reference', reference);
    await sb.rpc('release_order_stock', { p_order_id: o.id });
    throw e;
  }
}

/** Customer-safe view of an order (no internal notes, no full address). */
export async function publicOrderView(o) {
  const sb = db();
  const [{ data: items }, { data: events }] = await Promise.all([
    sb.from('order_items').select('product_name,variant_name,quantity,unit_price,unit_price_regular,line_total').eq('order_id', o.id),
    sb.from('order_events').select('message,created_at').eq('order_id', o.id).eq('is_public', true).order('created_at', { ascending: true }),
  ]);
  return {
    order_number: o.order_number, customer_first_name: o.customer_name.split(' ')[0], placed_at: o.created_at,
    payment_status: o.payment_status, fulfilment_status: o.fulfilment_status, fulfilment_method: o.fulfilment_method,
    delivery_quote_status: o.delivery_quote_status, ship_state: o.ship_state,
    subtotal: o.subtotal, discount_total: o.discount_total, delivery_fee: o.delivery_fee, total: o.total,
    est_days_min: o.est_days_min, est_days_max: o.est_days_max,
    courier: o.courier, tracking_number: o.tracking_number, dispatched_at: o.dispatched_at, delivery_notes: o.delivery_notes,
    items: items || [], events: events || [],
  };
}
