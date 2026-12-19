import { db, HttpError, getSettings } from './util.js';
import { priceCart, evaluateCode } from '../../../shared/pricing.js';
import { resolveDelivery } from '../../../shared/delivery.js';
import { STATES, norm } from '../../../shared/nigeria.js';

const MAX_QTY = 20;

/** Loads variants + promotions with the service role and prices the cart authoritatively. */
export async function loadCart(rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length) throw new HttpError(400, 'Your bag is empty.');
  if (rawItems.length > 40) throw new HttpError(400, 'Too many items in your bag.');
  const merged = new Map();
  for (const it of rawItems) {
    const q = Math.floor(Number(it.quantity));
    if (!it.variant_id || !(q >= 1)) throw new HttpError(400, 'Invalid item in your bag.');
    merged.set(it.variant_id, Math.min((merged.get(it.variant_id) || 0) + q, MAX_QTY));
  }
  const sb = db();
  const { data: variants, error } = await sb.from('variants')
    .select('id,name,price_override,available,is_published,product:products(id,name,category_id,regular_price,status,is_hidden,is_coming_soon,weight_grams,has_shades)')
    .in('id', [...merged.keys()]);
  if (error) throw new HttpError(500, 'Could not load your bag.');
  const byId = new Map((variants || []).map((v) => [v.id, v]));
  const lines = [], problems = [];
  for (const [id, quantity] of merged) {
    const v = byId.get(id);
    const label = v ? `${v.product?.name}${v.name ? ' — ' + v.name : ''}` : 'An item';
    if (!v || !v.is_published || v.product?.status !== 'published' || v.product.is_hidden) { problems.push({ variant_id: id, message: `${label} is no longer available.` }); continue; }
    if (v.product.is_coming_soon) { problems.push({ variant_id: id, message: `${label} is coming soon and cannot be ordered yet.` }); continue; }
    if (v.available < quantity) { problems.push({ variant_id: id, message: v.available ? `Only ${v.available} of ${label} left.` : `${label} is sold out.`, available: v.available }); continue; }
    lines.push({ variant: { id: v.id, name: v.name, price_override: v.price_override }, product: v.product, quantity });
  }
  if (problems.length) throw new HttpError(409, problems[0].message, { code: 'stock', problems });
  const { data: promos } = await sb.from('promotions').select('*, targets:promotion_targets(*)').eq('is_active', true);
  return priceCart(lines, promos || []);
}

export async function applyCode(codeText, cart) {
  if (!codeText) return { code: null, discount: 0 };
  const { data: row } = await db().from('discount_codes').select('*').ilike('code', String(codeText).trim()).maybeSingle();
  const r = row ? evaluateCode(row, cart.subtotal, cart.hasSaleItems) : { ok: false, error: 'That code is not valid.' };
  if (!r.ok) throw new HttpError(422, r.error, { code: 'discount_code' });
  return { code: row.code, discount: r.discount };
}

/** Delivery resolution against the configured rates (service role sees disabled rows too). */
export async function deliveryFor({ state, city, area }, cart, fulfilment) {
  const sb = db();
  const [{ data: rates }, { data: tiers }] = await Promise.all([sb.from('delivery_rates').select('*'), sb.from('delivery_weight_tiers').select('*')]);
  return resolveDelivery({ state, city, area, rates: rates || [], tiers: tiers || [], fulfilment, subtotal: cart.subtotal, weight: cart.weight });
}

export function validateAddress(a = {}) {
  const state = STATES.find((s) => norm(s) === norm(a.state));
  if (!state) throw new HttpError(400, 'Please select a valid Nigerian state.');
  return state;
}
