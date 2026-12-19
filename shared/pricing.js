// Pricing rules shared by the storefront (display) and the server (authoritative).
// Regular prices are never overwritten: sale prices are derived at read time from live promotions.

export const money = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');

export function isPromoLive(p, now = new Date()) {
  if (!p || !p.is_active) return false;
  if (p.starts_at && new Date(p.starts_at) > now) return false;
  if (p.ends_at && new Date(p.ends_at) <= now) return false;
  return true;
}

export const regularPriceOf = (variant, product) => variant?.price_override ?? product.regular_price;

// Most specific target wins: shade > product > category.
function findTarget(promo, variant, product) {
  if (promo.scope === 'all') return {};
  const t = promo.targets || [];
  return t.find((x) => x.variant_id && x.variant_id === variant.id)
      || t.find((x) => x.product_id && x.product_id === product.id)
      || t.find((x) => x.category_id && x.category_id === product.category_id)
      || null;
}

/** Returns { regular, price, onSale, promoName, promoId, savingsPct } — best (lowest) live promotion wins; promotions never stack. */
export function priceFor(variant, product, promotions = [], now = new Date()) {
  const regular = regularPriceOf(variant, product);
  let best = null;
  for (const promo of promotions) {
    if (!isPromoLive(promo, now)) continue;
    const target = findTarget(promo, variant, product);
    if (!target) continue;
    let price;
    if (promo.kind === 'percent') price = regular - Math.round((regular * Math.min(promo.value, 100)) / 100);
    else if (promo.kind === 'fixed') price = Math.max(regular - promo.value, 0);
    else price = target.custom_price;
    if (price == null || price >= regular) continue;
    if (!best || price < best.price) best = { price, promo };
  }
  if (!best) return { regular, price: regular, onSale: false, savingsPct: 0 };
  return { regular, price: best.price, onSale: true, promoName: best.promo.name, promoId: best.promo.id,
           savingsPct: regular > 0 ? Math.round(((regular - best.price) / regular) * 100) : 0 };
}

/** Price range for a product card: [min, max] across purchasable shades. */
export function productPriceRange(product, variants, promotions, now) {
  const vs = variants.length ? variants : [null];
  const ps = vs.map((v) => priceFor(v || {}, product, promotions, now));
  const prices = ps.map((p) => p.price);
  const regs = ps.map((p) => p.regular);
  return { min: Math.min(...prices), max: Math.max(...prices), regMin: Math.min(...regs), regMax: Math.max(...regs), onSale: ps.some((p) => p.onSale),
           savingsPct: Math.max(...ps.map((p) => p.savingsPct)) };
}

/**
 * Validates a discount code against a cart. Rules:
 *  - must be active, inside its dates, under its usage limit and meet its minimum;
 *  - not combinable with sale prices unless the administrator allowed it for that code.
 */
export function evaluateCode(code, subtotal, hasSaleItems, now = new Date()) {
  if (!code) return { ok: false, error: 'Enter a discount code.' };
  if (!code.is_active) return { ok: false, error: 'This code is not active.' };
  if (code.starts_at && new Date(code.starts_at) > now) return { ok: false, error: 'This code is not active yet.' };
  if (code.expires_at && new Date(code.expires_at) <= now) return { ok: false, error: 'This code has expired.' };
  if (code.usage_limit != null && code.used_count >= code.usage_limit) return { ok: false, error: 'This code has reached its usage limit.' };
  if (subtotal < (code.min_subtotal || 0)) return { ok: false, error: `This code needs a minimum order of ${money(code.min_subtotal)}.` };
  if (hasSaleItems && !code.allow_with_sales) return { ok: false, error: 'This code cannot be combined with sale prices.' };
  const raw = code.kind === 'percent' ? Math.round((subtotal * Math.min(code.value, 100)) / 100) : code.value;
  return { ok: true, discount: Math.min(raw, subtotal) };
}

/** lines: [{ variant, product, quantity }] → priced lines + totals (delivery excluded). */
export function priceCart(lines, promotions, now = new Date()) {
  const out = lines.map((l) => {
    const p = priceFor(l.variant, l.product, promotions, now);
    return { ...l, unit_regular: p.regular, unit_price: p.price, onSale: p.onSale, promoName: p.promoName, line_total: p.price * l.quantity, line_regular: p.regular * l.quantity };
  });
  const regular = out.reduce((a, l) => a + l.line_regular, 0);
  const subtotal = out.reduce((a, l) => a + l.line_total, 0);
  return { lines: out, regular, subtotal, saleDiscount: regular - subtotal, hasSaleItems: out.some((l) => l.onSale),
           weight: out.reduce((a, l) => a + (l.product.weight_grams || 0) * l.quantity, 0) };
}
