import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { publicDb, VARIANT_COLS } from './supabase';
import { isPromoLive } from '../../shared/pricing.js';
import { PREVIEW } from './preview-flag';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

/** Loads everything the storefront needs once (small catalogue) and exposes it through context. */
export function StoreProvider({ children }) {
  const [state, setState] = useState({ loading: true, error: null, settings: {}, categories: [], products: [], variants: [], images: [], promotions: [], rates: [] });
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      if (PREVIEW) { const m = await import('./preview.js'); setState({ loading: false, error: null, ...m.previewCatalogue() }); return; }
      const [s, c, p, v, i, pr, r] = await Promise.all([
        publicDb.from('settings').select('key,value'),
        publicDb.from('categories').select('*').order('sort_order'),
        publicDb.from('products').select('*').order('sort_order'),
        publicDb.from('variants').select(VARIANT_COLS).order('sort_order'),
        publicDb.from('product_images').select('id,product_id,variant_id,url,thumb_url,alt,sort_order,is_primary').eq('is_primary', true),
        publicDb.from('promotions').select('*, targets:promotion_targets(*)'),
        publicDb.from('delivery_rates').select('state,city,area'),
      ]);
      const err = [s, c, p, v, i, pr, r].find((x) => x.error);
      if (err) throw err.error;
      setState({ loading: false, error: null, settings: Object.fromEntries(s.data.map((x) => [x.key, x.value])), categories: c.data, products: p.data, variants: v.data, images: i.data, promotions: pr.data, rates: r.data });
    } catch (e) { console.error(e); setState((st) => ({ ...st, loading: false, error: 'We could not load the store. Please refresh.' })); }
  }, []);

  useEffect(() => { load(); }, [load, tick]);
  // refresh when a promotion starts/ends so prices, banners and the Sale link flip without a reload
  useEffect(() => {
    const times = state.promotions.flatMap((p) => [p.starts_at, p.ends_at]).filter(Boolean).map((t) => new Date(t).getTime()).filter((t) => t > Date.now());
    if (!times.length) return;
    const ms = Math.min(Math.min(...times) - Date.now() + 1500, 2 ** 31 - 1);
    const id = setTimeout(() => setTick((n) => n + 1), ms);
    return () => clearTimeout(id);
  }, [state.promotions]);

  const value = useMemo(() => {
    const now = new Date();
    const livePromos = state.promotions.filter((p) => isPromoLive(p, now));
    const variantsByProduct = new Map();
    state.variants.forEach((v) => { if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []); variantsByProduct.get(v.product_id).push(v); });
    const primaryImage = (productId, variantId) => state.images.find((x) => x.variant_id === variantId && variantId) || state.images.find((x) => x.product_id === productId && !x.variant_id)
      || (variantsByProduct.get(productId) || []).map((v) => state.images.find((x) => x.variant_id === v.id)).find(Boolean) || null;
    const catById = new Map(state.categories.map((c) => [c.id, c]));
    // menus, homepage and filters list only categories that have at least one visible product (no empty pages)
    const categories = state.categories.filter((c) => state.products.some((p) => p.category_id === c.id && !p.is_hidden));
    return { ...state, categories, livePromos, variantsByProduct, primaryImage, catById, reload: () => setTick((n) => n + 1),
      hasSale: livePromos.length > 0, fulfilment: state.settings.fulfilment || {}, contact: state.settings.contact || {} };
  }, [state]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
