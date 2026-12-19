import { isLagos, norm } from './nigeria.js';

const inWindow = (w, now) => (!w?.starts_at || new Date(w.starts_at) <= now) && (!w?.ends_at || new Date(w.ends_at) > now);

/**
 * Resolves home delivery for an address. Never invents a rate:
 *  status 'ok'          — a fee is configured (possibly free via an active free-delivery promotion)
 *  status 'quote'       — no usable rate configured: the customer must request a quotation
 *  status 'unavailable' — delivery is switched off (globally or for that location)
 */
export function resolveDelivery({ state, city, area, rates = [], tiers = [], fulfilment = {}, subtotal = 0, weight = 0, now = new Date() }) {
  const lagos = isLagos(state);
  const defaults = lagos ? fulfilment.lagos_days || { min: 1, max: 2 } : fulfilment.other_days || { min: 3, max: 5 };
  const base = { isLagos: lagos, minDays: defaults.min, maxDays: defaults.max };
  if (fulfilment.home_delivery_enabled === false) return { ...base, status: 'unavailable', reason: 'Home delivery is temporarily unavailable. Please choose pickup or your own dispatch rider.' };
  if (!state) return { ...base, status: 'incomplete' };

  const inState = rates.filter((r) => norm(r.state) === norm(state));
  const byArea = inState.find((r) => r.city && r.area && norm(r.city) === norm(city) && norm(r.area) === norm(area));
  const byCity = inState.find((r) => r.city && !r.area && norm(r.city) === norm(city));
  const byState = inState.find((r) => !r.city && !r.area);
  const rate = byArea || byCity || byState;
  if (!rate) return { ...base, status: 'quote' };
  if (!rate.is_enabled) return { ...base, status: 'unavailable', reason: 'We are not delivering to this location right now.' };

  const days = { minDays: rate.min_days ?? base.minDays, maxDays: rate.max_days ?? base.maxDays, isLagos: lagos };
  const rateTiers = tiers.filter((t) => t.rate_id === rate.id).sort((a, b) => a.up_to_grams - b.up_to_grams);
  let fee = null;
  if (rateTiers.length && weight > 0) {
    const t = rateTiers.find((x) => x.up_to_grams >= weight);
    fee = t ? t.fee : null;                       // heavier than every configured tier => quotation
  } else if (rate.fee != null) fee = rate.fee;
  else if (rateTiers.length) fee = null;
  if (fee == null) return { ...days, status: 'quote' };

  const fd = fulfilment.free_delivery;
  if (fd?.enabled && inWindow(fd, now) && subtotal >= (fd.min_subtotal || 0)) return { ...days, status: 'ok', fee: 0, free: true, regularFee: fee, label: fd.label || 'Free delivery' };
  return { ...days, status: 'ok', fee, free: false };
}

export const timelineText = (min, max) => (min === max ? `${min} working day${min === 1 ? '' : 's'}` : `${min} to ${max} working days`);
