import { db, HttpError } from './util.js';
import { verifyTransaction } from './paystack.js';
import { notifyOrder, checkLowStock } from './email.js';

/**
 * Verifies a reference with Paystack (server-to-server) and finalises it atomically in the database.
 * Safe to call any number of times (webhook + callback + retries): only the first success deducts
 * stock, marks the order paid and sends emails.
 */
export async function settleReference(reference) {
  const sb = db();
  const { data: pay } = await sb.from('payments').select('id,order_id,status,provider').eq('reference', reference).maybeSingle();
  if (!pay || pay.provider !== 'paystack') throw new HttpError(404, 'Unknown payment reference.');
  if (pay.status === 'success') return { state: 'paid', orderId: pay.order_id };

  const v = await verifyTransaction(reference);
  const tx = v.data || {};
  if (tx.status === 'success') {
    const { data, error } = await sb.rpc('finalize_payment', { p_reference: reference, p_amount_kobo: tx.amount, p_currency: tx.currency, p_raw: v });
    if (error) { console.error('finalize_payment failed', error); throw new HttpError(500, 'Could not record the payment. We will retry automatically.'); }
    if (data.status === 'amount_mismatch') return { state: 'mismatch', orderId: data.order_id };
    if (data.status === 'paid' && data.first_time) {
      await notifyOrder(data.order_id, 'order_paid', { isQuoteOrder: data.is_quote_order });
      await checkLowStock();
    }
    return { state: 'paid', orderId: data.order_id };
  }
  if (tx.status === 'failed' || tx.status === 'reversed') {
    await sb.rpc('fail_payment', { p_reference: reference, p_raw: v });
    return { state: 'failed', orderId: pay.order_id };
  }
  return { state: 'pending', orderId: pay.order_id };      // 'abandoned' / 'ongoing' / 'pending': customer has not completed payment
}
