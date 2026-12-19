import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { useStore } from './store';
import { priceFor } from '../../shared/pricing.js';

import { PREVIEW } from './preview-flag';
const KEY = PREVIEW ? 'tyrem-bag-preview' : 'tyrem-bag-v1';
const Ctx = createContext(null);
export const useCart = () => useContext(Ctx);
const MAX = 20;

// Only non-sensitive data (variant ids + quantities) is kept in localStorage. Prices are always recomputed.
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } };

export function CartProvider({ children }) {
  const { products, variantsByProduct, variants, livePromos, loading } = useStore();
  const [items, setItems] = useState(read);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* private mode */ } }, [items]);
  useEffect(() => { const f = (e) => { if (e.key === KEY) setItems(read()); }; window.addEventListener('storage', f); return () => window.removeEventListener('storage', f); }, []);

  const add = useCallback((variantId, qty = 1) => setItems((cur) => {
    const ex = cur.find((i) => i.variant_id === variantId);
    return ex ? cur.map((i) => (i === ex ? { ...i, quantity: Math.min(i.quantity + qty, MAX) } : i)) : [...cur, { variant_id: variantId, quantity: Math.min(qty, MAX) }];
  }), []);
  const setQty = useCallback((variantId, q) => setItems((cur) => (q <= 0 ? cur.filter((i) => i.variant_id !== variantId) : cur.map((i) => (i.variant_id === variantId ? { ...i, quantity: Math.min(q, MAX) } : i)))), []);
  const remove = useCallback((variantId) => setItems((cur) => cur.filter((i) => i.variant_id !== variantId)), []);
  const clear = useCallback(() => setItems([]), []);

  const lines = useMemo(() => {
    const pById = new Map(products.map((p) => [p.id, p])), vById = new Map(variants.map((v) => [v.id, v]));
    return items.map((it) => {
      const v = vById.get(it.variant_id), p = v && pById.get(v.product_id);
      if (!v || !p) return { ...it, missing: true };
      const price = priceFor(v, p, livePromos);
      const q = Math.min(it.quantity, Math.max(v.available, 0));
      return { ...it, variant: v, product: p, price, line_total: price.price * it.quantity, available: v.available, over: it.quantity > v.available, soldOut: v.available <= 0, coming: p.is_coming_soon, q };
    });
  }, [items, products, variants, livePromos]);

  // once the catalogue has loaded, drop items that no longer exist
  useEffect(() => { if (!loading && lines.some((l) => l.missing)) setItems((cur) => cur.filter((i) => lines.find((l) => l.variant_id === i.variant_id && !l.missing))); }, [loading, lines]);

  const valid = lines.filter((l) => !l.missing);
  const value = { items, lines: valid, add, setQty, remove, clear, count: valid.reduce((a, l) => a + l.quantity, 0),
    subtotal: valid.reduce((a, l) => a + l.line_total, 0), regular: valid.reduce((a, l) => a + l.price.regular * l.quantity, 0),
    blocked: valid.some((l) => l.over || l.soldOut || l.coming) };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
