import { handler, json, requireAdmin, rateLimit, HttpError, siteUrl } from './_lib/util.js';
import { checkPaystackAuth, paystackAdvice } from './_lib/paystack.js';

export const config = { path: '/api/admin-payment-check' };

/**
 * Administrator-only, read-only check: can THIS deployed backend authenticate with Paystack using its
 * current PAYSTACK_SECRET_KEY? Returns only safe facts (key type, length, one-way fingerprint, Paystack's
 * yes/no and message). It never returns or logs the key, authorization headers or any transaction/customer data,
 * and it creates, changes and charges nothing.
 */
export default handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const admin = await requireAdmin(req);                 // 401/403 for anyone who is not a signed-in admin
  await rateLimit(`paycheck:${admin.id}`, 10, 600);
  const result = await checkPaystackAuth();
  const base = siteUrl(), webhookUrl = `${base}/api/paystack-webhook`;
  console.log('[paystack-check]', JSON.stringify({ mode: result.key.mode, authenticated: result.paystack.authenticated, problem: result.paystack.problem }));
  return json({ checked_at: new Date().toISOString(), ...result, site: { url: base, webhook_url: webhookUrl }, advice: paystackAdvice(result, { siteUrl: base, webhookUrl }) });
});
