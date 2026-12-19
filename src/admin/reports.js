import { db, fetchAll } from './ui';
import { lagosYmd } from '../lib/format';

export const CLOSED = ['delivered', 'collected', 'cancelled', 'refunded'];
// A sale counts once money has been (or, for manual sales, will be) received — never an unpaid website checkout, never a cancelled order.
export const counted = (o) => o.fulfilment_status !== 'cancelled' && (o.is_manual || ['paid', 'partially_refunded', 'refunded'].includes(o.payment_status));

export const fetchOrders = (fromIso, toIso) => fetchAll(() => db.from('orders').select('*, items:order_items(*)').gte('sale_date', fromIso).lte('sale_date', toIso).order('sale_date', { ascending: false }));

export function summarise(orders) {
  const all = orders.filter(counted);
  const S = { orders: all.length, completed: all.filter((o) => ['delivered', 'collected'].includes(o.fulfilment_status)).length, productRevenue: 0, delivery: 0, received: 0, refunds: 0, outstanding: 0, discounts: 0, saleDiscounts: 0, codeDiscounts: 0,
    website: { n: 0, rev: 0 }, manual: { n: 0, rev: 0 }, byChannel: {}, byProduct: {}, byShade: {}, byDay: {} };
  for (const o of all) {
    const rev = o.subtotal - o.discount_total;
    S.productRevenue += rev; S.delivery += o.delivery_fee; S.received += o.amount_paid; S.refunds += o.refunded_total;
    S.outstanding += Math.max(o.total - o.amount_paid, 0); S.saleDiscounts += o.sale_discount_total; S.codeDiscounts += o.discount_total; S.discounts += o.sale_discount_total + o.discount_total;
    const g = o.is_manual ? S.manual : S.website; g.n++; g.rev += rev;
    const ch = (S.byChannel[o.channel] ||= { orders: 0, revenue: 0, received: 0 }); ch.orders++; ch.revenue += rev; ch.received += o.amount_paid;
    const day = lagosYmd(new Date(o.sale_date)); const d = (S.byDay[day] ||= { received: 0, orders: 0 }); d.received += o.amount_paid - o.refunded_total; d.orders++;
    for (const i of o.items) {
      const p = (S.byProduct[i.product_name] ||= { units: 0, revenue: 0 }); p.units += i.quantity; p.revenue += i.line_total;
      if (i.variant_name) { const k = `${i.product_name} — ${i.variant_name}`; const s = (S.byShade[k] ||= { units: 0, revenue: 0 }); s.units += i.quantity; s.revenue += i.line_total; }
    }
  }
  S.netReceived = S.received - S.refunds;
  return S;
}
export const top = (obj, n = 10) => Object.entries(obj).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.units - a.units || b.revenue - a.revenue).slice(0, n);
