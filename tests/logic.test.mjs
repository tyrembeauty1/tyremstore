import assert from 'node:assert/strict';
import { priceFor, priceCart, evaluateCode, isPromoLive } from '../shared/pricing.js';
import { resolveDelivery } from '../shared/delivery.js';
import { STATES } from '../shared/nigeria.js';

const product = { id: 'p1', category_id: 'c1', regular_price: 4500, weight_grams: 50 };
const v1 = { id: 'v1' }, v2 = { id: 'v2', price_override: 5000 };
const now = new Date('2026-12-16T12:00:00Z');
const promo = (o) => ({ id: 'x', name: 'Test', kind: 'percent', value: 20, scope: 'all', is_active: true, targets: [], ...o });

assert.equal(STATES.length, 37);
// pricing
assert.equal(priceFor(v1, product, [], now).price, 4500);
assert.deepEqual(priceFor(v1, product, [promo()], now).price, 3600);
assert.equal(priceFor(v1, product, [promo()], now).savingsPct, 20);
assert.equal(priceFor(v1, product, [promo({ is_active: false })], now).price, 4500, 'inactive promo');
assert.equal(priceFor(v1, product, [promo({ ends_at: '2026-12-16T11:00:00Z' })], now).price, 4500, 'ended => regular price restored');
assert.equal(priceFor(v1, product, [promo({ starts_at: '2026-12-17T00:00:00Z' })], now).price, 4500, 'not started');
assert.equal(priceFor(v2, product, [promo()], now).regular, 5000, 'shade override');
assert.equal(priceFor(v1, product, [promo({ scope: 'selected', targets: [{ category_id: 'c2' }] })], now).onSale, false, 'other category');
assert.equal(priceFor(v1, product, [promo({ scope: 'selected', targets: [{ product_id: 'p1' }] })], now).price, 3600);
assert.equal(priceFor(v1, product, [promo({ scope: 'selected', kind: 'price', targets: [{ variant_id: 'v1', custom_price: 3000 }] })], now).price, 3000, 'custom price');
assert.equal(priceFor(v1, product, [promo({ kind: 'fixed', value: 500 }), promo({ id: 'y', value: 10 }), promo({ id: 'z' })], now).price, 3600, 'best single promo, no stacking (20% beats 500 off beats 10%)');
assert.equal(priceFor(v1, product, [promo({ kind: 'price', scope: 'selected', targets: [{ variant_id: 'v1', custom_price: 9999 }] })], now).onSale, false, 'custom price above regular ignored');
// cart + codes
const cart = priceCart([{ variant: v1, product, quantity: 2 }], [promo()], now);
assert.equal(cart.subtotal, 7200); assert.equal(cart.saleDiscount, 1800); assert.ok(cart.hasSaleItems);
const code = { is_active: true, kind: 'percent', value: 10, min_subtotal: 0, used_count: 0, allow_with_sales: false };
assert.equal(evaluateCode(code, 7200, true, now).ok, false, 'code not allowed with sale');
assert.equal(evaluateCode({ ...code, allow_with_sales: true }, 7200, true, now).discount, 720);
assert.equal(evaluateCode(code, 9000, false, now).discount, 900);
assert.equal(evaluateCode({ ...code, expires_at: '2026-12-01T00:00:00Z' }, 9000, false, now).ok, false, 'expired');
assert.equal(evaluateCode({ ...code, usage_limit: 1, used_count: 1 }, 9000, false, now).ok, false, 'limit');
assert.equal(evaluateCode({ ...code, kind: 'fixed', value: 99999 }, 9000, false, now).discount, 9000, 'capped at subtotal');
// delivery
const ful = { home_delivery_enabled: true, lagos_days: { min: 1, max: 2 }, other_days: { min: 3, max: 5 } };
const rates = [
  { id: 'r1', state: 'Lagos', city: null, area: null, fee: 2500, is_enabled: true },
  { id: 'r2', state: 'Lagos', city: 'Ikeja', area: null, fee: 2000, is_enabled: true },
  { id: 'r3', state: 'Lagos', city: 'Ikeja', area: 'Allen', fee: 1800, is_enabled: true },
  { id: 'r4', state: 'Oyo', city: null, area: null, fee: null, is_enabled: true },
  { id: 'r5', state: 'Rivers', city: null, area: null, fee: 4000, is_enabled: false },
  { id: 'r6', state: 'Kano', city: null, area: null, fee: 3000, is_enabled: true, min_days: 4, max_days: 6 },
  { id: 'r7', state: 'Edo', city: null, area: null, fee: null, is_enabled: true },
];
const tiers = [{ rate_id: 'r7', up_to_grams: 500, fee: 3000 }, { rate_id: 'r7', up_to_grams: 1000, fee: 4500 }];
const rd = (o) => resolveDelivery({ rates, tiers, fulfilment: ful, ...o });
assert.equal(rd({ state: 'lagos', city: 'Ikeja', area: 'Allen' }).fee, 1800, 'area rate wins');
assert.equal(rd({ state: 'Lagos', city: 'IKEJA', area: 'Other' }).fee, 2000, 'city rate, case-insensitive');
assert.equal(rd({ state: 'Lagos', city: 'Lekki' }).fee, 2500, 'state rate');
assert.deepEqual([rd({ state: 'Lagos', city: 'Lekki' }).minDays, rd({ state: 'Lagos', city: 'Lekki' }).maxDays], [1, 2], 'Lagos auto 1-2 days');
assert.ok(rd({ state: 'Lagos', city: 'Lekki' }).isLagos);
assert.equal(rd({ state: 'Oyo' }).status, 'quote', 'configured row without fee => quote');
assert.deepEqual([rd({ state: 'Oyo' }).minDays, rd({ state: 'Oyo' }).maxDays], [3, 5], 'outside Lagos auto 3-5 days');
assert.equal(rd({ state: 'Abuja' }).status, 'quote', 'unconfigured => quote, never free');
assert.equal(rd({ state: 'Rivers' }).status, 'unavailable', 'disabled location');
assert.equal(rd({ state: 'Kano' }).maxDays, 6, 'custom timeline');
assert.equal(rd({ state: 'Edo', weight: 400 }).fee, 3000, 'weight tier 1');
assert.equal(rd({ state: 'Edo', weight: 800 }).fee, 4500, 'weight tier 2');
assert.equal(rd({ state: 'Edo', weight: 5000 }).status, 'quote', 'over heaviest tier => quote');
assert.equal(rd({ state: 'Edo', weight: 0 }).status, 'quote', 'unknown weight with tiers only => quote');
assert.equal(resolveDelivery({ state: 'Lagos', rates, fulfilment: { ...ful, home_delivery_enabled: false } }).status, 'unavailable', 'global switch');
const free = { ...ful, free_delivery: { enabled: true, min_subtotal: 10000 } };
assert.equal(resolveDelivery({ state: 'Kano', rates, fulfilment: free, subtotal: 12000, now }).fee, 0, 'free delivery promo');
assert.equal(resolveDelivery({ state: 'Kano', rates, fulfilment: free, subtotal: 5000, now }).fee, 3000, 'below free threshold');
assert.equal(resolveDelivery({ state: 'Abuja', rates, fulfilment: free, subtotal: 50000, now }).status, 'quote', 'free promo never applies to unconfigured destinations');

// ── Shade-level pricing (Lip Gloss shades share the product price; lipliner shades use their own) ──
{
  const gloss = { id: 'g', category_id: 'cg', regular_price: 4500 };
  const mocha = { id: 'mocha' }, shine = { id: 'shine' }, special = { id: 'special', price_override: 5000 };
  assert.equal(priceFor(mocha, gloss, [], now).price, 4500, 'shade inherits product regular price');
  assert.equal(priceFor(special, gloss, [], now).regular, 5000, 'shade regular price can be edited independently');
  // a promotional price on ONE shade only affects that shade, and never overwrites the regular price
  const shadePromo = promo({ id: 's1', kind: 'price', scope: 'selected', targets: [{ variant_id: 'mocha', custom_price: 3800 }] });
  const m = priceFor(mocha, gloss, [shadePromo], now), sh = priceFor(shine, gloss, [shadePromo], now);
  assert.equal(m.price, 3800); assert.equal(m.regular, 4500); assert.equal(m.onSale, true);
  assert.equal(sh.price, 4500); assert.equal(sh.onSale, false, 'other shades unaffected');
  // switching the promo off restores the regular price
  assert.equal(priceFor(mocha, gloss, [{ ...shadePromo, is_active: false }], now).price, 4500);
  // a shade promo may not be higher than the regular price
  assert.equal(priceFor(mocha, gloss, [promo({ kind: 'price', scope: 'selected', targets: [{ variant_id: 'mocha', custom_price: 9000 }] })], now).onSale, false);
  // each shade is its own bag line and is priced separately
  const cart = priceCart([{ variant: mocha, product: gloss, quantity: 2 }, { variant: shine, product: gloss, quantity: 1 }], [shadePromo], now);
  assert.equal(cart.subtotal, 3800 * 2 + 4500);
}
console.log('LOGIC TESTS PASSED');
