import { useState } from 'react';
import { useQuery, Loading, downloadCsv } from './ui';
import { fetchOrders, summarise, top, counted } from './reports';
import { Bars } from './Overview';
import { money, lagosYmd, lagosDayStart, lagosDayEnd, CHANNEL_LABELS, STATUS_LABELS, PAY_LABELS } from '../lib/format';

const add = (ymd, n) => lagosYmd(new Date(lagosDayStart(ymd).getTime() + n * 86400000));
const Table = ({ rows, cols }) => rows.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr>{cols.map(([h, , r]) => <th key={h} className={r ? 'num' : ''}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{cols.map(([h, f, right]) => <td key={h} className={right ? 'num' : ''}>{f(r)}</td>)}</tr>)}</tbody></table></div> : <div className="empty small">No data in this range.</div>;

export default function Reports() {
  const today = lagosYmd();
  const [preset, setPreset] = useState('month'), [from, setFrom] = useState(today.slice(0, 8) + '01'), [to, setTo] = useState(today);
  const choose = (p) => { setPreset(p); if (p === 'daily') { setFrom(today); setTo(today); } if (p === 'weekly') { setFrom(add(today, -6)); setTo(today); } if (p === 'month') { setFrom(today.slice(0, 8) + '01'); setTo(today); } };
  const q = useQuery(async () => { const orders = await fetchOrders(lagosDayStart(from).toISOString(), lagosDayEnd(to).toISOString()); return { orders, S: summarise(orders) }; }, [from, to]);
  const S = q.data?.S;
  const exportOrders = () => downloadCsv(`tyrem-orders-${from}-to-${to}.csv`, q.data.orders.filter(counted).map((o) => ({ order_number: o.order_number, date: o.sale_date, channel: CHANNEL_LABELS[o.channel], customer: o.customer_name, products_before_sale: o.items_regular_total, sale_discount: o.sale_discount_total, subtotal: o.subtotal, code_or_manual_discount: o.discount_total, product_revenue: o.subtotal - o.discount_total, delivery_fee: o.delivery_fee, total: o.total, amount_received: o.amount_paid, outstanding: Math.max(o.total - o.amount_paid, 0), refunded: o.refunded_total, payment_status: PAY_LABELS[o.payment_status], fulfilment_status: STATUS_LABELS[o.fulfilment_status] })));
  const exportLines = () => downloadCsv(`tyrem-sold-items-${from}-to-${to}.csv`, q.data.orders.filter(counted).flatMap((o) => o.items.map((i) => ({ order_number: o.order_number, date: o.sale_date, channel: CHANNEL_LABELS[o.channel], product: i.product_name, shade: i.variant_name || '', quantity: i.quantity, regular_price: i.unit_price_regular, price_charged: i.unit_price, line_total: i.line_total, promotion: i.promotion_name || '' }))));
  const days = []; if (S) for (let d = from; d <= to && days.length < 366; d = add(d, 1)) days.push({ k: d, v: S.byDay[d]?.received || 0 });
  return (<>
    <h1>Sales reports</h1><p className="muted">Product revenue excludes delivery fees. Unpaid balances are shown as outstanding, never as received. Prices are the ones customers actually paid. Website orders count once paid; cancelled orders are excluded.</p>
    <div className="toolbar-adm"><div className="tabs" style={{ margin: 0 }}>{[['daily', 'Today'], ['weekly', 'Last 7 days'], ['month', 'This month'], ['custom', 'Custom']].map(([k, l]) => <button key={k} className={`tab${preset === k ? ' on' : ''}`} onClick={() => choose(k)}>{l}</button>)}</div>
      <label className="small inline">From <input type="date" value={from} max={to} onChange={(e) => { setPreset('custom'); setFrom(e.target.value); }} /></label><label className="small inline">To <input type="date" value={to} min={from} max={today} onChange={(e) => { setPreset('custom'); setTo(e.target.value); }} /></label>
      <button className="btn ghost sm" disabled={!S?.orders} onClick={exportOrders}>Export orders (CSV)</button><button className="btn ghost sm" disabled={!S?.orders} onClick={exportLines}>Export items (CSV)</button></div>
    <Loading q={q} />
    {S && (S.orders === 0 ? <div className="empty">No sales in this date range.</div> : <>
      <div className="stats">{[['Product revenue', money(S.productRevenue), 'after discounts, excl. delivery'], ['Amount received', money(S.received), 'before refunds'], ['Refunds', money(S.refunds)], ['Net received', money(S.netReceived)], ['Outstanding', money(S.outstanding), 'unpaid balances'], ['Delivery fees', money(S.delivery), 'recorded separately'], ['Discounts applied', money(S.discounts), `sales ${money(S.saleDiscounts)} · codes/manual ${money(S.codeDiscounts)}`], ['Total orders', S.orders], ['Completed orders', S.completed, 'delivered or collected'], ['Website sales', `${S.website.n} · ${money(S.website.rev)}`], ['Manual sales', `${S.manual.n} · ${money(S.manual.rev)}`]].map(([k, v, s]) => <div className="stat" key={k}><div className="k">{k}</div><div className="v" style={{ fontSize: '1.5rem' }}>{v}</div>{s && <div className="s">{s}</div>}</div>)}</div>
      <div className="panel"><h2>Received per day</h2><Bars series={days} /></div>
      <h2>By channel</h2><Table rows={Object.entries(S.byChannel).map(([k, v]) => ({ name: CHANNEL_LABELS[k], ...v }))} cols={[['Channel', (r) => r.name], ['Orders', (r) => r.orders, 1], ['Product revenue', (r) => money(r.revenue), 1], ['Received', (r) => money(r.received), 1]]} />
      <h2>By product</h2><Table rows={top(S.byProduct, 50)} cols={[['Product', (r) => r.name], ['Units', (r) => r.units, 1], ['Sales', (r) => money(r.revenue), 1]]} />
      <h2>By shade</h2><Table rows={top(S.byShade, 100)} cols={[['Shade', (r) => r.name], ['Units', (r) => r.units, 1], ['Sales', (r) => money(r.revenue), 1]]} /></>)}
  </>);
}
