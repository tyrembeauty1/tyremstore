import { handler, json, db } from './_lib/util.js';
import { validSignature } from './_lib/paystack.js';
import { settleReference } from './_lib/payments.js';

export const config = { path: '/api/paystack-webhook' };

// Authenticated Paystack webhook. Signature is checked against the RAW body; the transaction is then
// re-verified with Paystack's API before anything is marked paid. Replays are harmless (idempotent).
export default handler(async (req) => {
  if (req.method !== 'POST') return json({ ok: true });
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-paystack-signature'))) {
    console.error('[paystack-webhook] rejected: signature did not match (check that PAYSTACK_SECRET_KEY is the key for the same Paystack mode and account as the webhook)');
    return json({ error: 'invalid signature' }, 401);
  }
  let evt; try { evt = JSON.parse(raw); } catch { return json({ error: 'bad payload' }, 400); }
  const ref = evt?.data?.reference;
  await db().from('webhook_events').upsert({ provider: 'paystack', event_key: `${evt.event}:${evt.data?.id ?? ref}`, event_type: evt.event }, { onConflict: 'provider,event_key', ignoreDuplicates: true });
  if (evt.event === 'charge.success' && ref) {
    try { await settleReference(ref); }
    catch (e) {
      if (e.status === 404) return json({ ok: true, ignored: 'unknown reference' });   // not one of ours
      throw e;                                                                         // 5xx => Paystack retries
    }
  }
  return json({ ok: true });
});
