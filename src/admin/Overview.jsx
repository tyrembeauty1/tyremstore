import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db, useQuery, must, Loading, fetchAll } from './ui';
import { fetchOrders, summarise, top, counted, CLOSED } from './reports';
import { money, fmtDateTime, lagosYmd, lagosDayStart, lagosDayEnd, PAY_LABELS, STATUS_LABELS, CHANNEL_LABELS, payTone } from '../lib/format';

export const Bars = ({ series }) => {
  const max = Math.max(...series.map((s) => s.v), 1);
  return <><div className="bars" role="img" aria-label="Sales per day">{series.map((s) => <div key={s.k} className="b" style={{ height: `${Math.max((s.v / max) * 100, s.v ? 3 : 1)}%` }}><span>{s.k}: {money(s.v)}</span></div>)}</div><div className="bar-axis"><span>{series[0]?.k}</span><span>{series.at(-1)?.k}</span></div></>;
};
const addDays = (ymd, n) => lagosYmd(new Date(lagosDayStart(ymd).getTime() + n * 86400000));

export default function Overview() {
  const nav = useNavigate();
  const today = lagosYmd();
  const [from, setFrom] = useState(addDays(today, -29)), [to, setTo] = useState(today);
  const q = useQuery(async () => {
    const monthStart = today.slice(0, 8) + '01';
    const [range, week, month, todayO, recent, variants, allOrders] = await Promise.all([
      fetchOrders(lagosDayStart(from).toISOString(), lagosDayEnd(to).toISOString()),
      fetchOrders(lagosDayStart(addDays(today, -6)).toISOString(), lagosDayEnd(today).toISOString()),
      fetchOrders(lagosDayStart(monthStart).toISOString(), lagosDayEnd(today).toISOString()),
      fetchOrders(lagosDayStart(today).toISOString(), lagosDayEnd(today).toISOString()),
      db.from('orders').select('id,order_number,customer_name,channel,total,amount_paid,payment_status,fulfilment_status,sale_date,is_manual').order('created_at', { ascending: false }).limit(10).then(must),
      fetchAll(() => db.from('variants').select('id,name,stock_on_hand,stock_reserved,available,is_published,low_stock_threshold,product:products(name,status,low_stock_threshold)')),
      db.from('orders').select('id', { count: 'exact', head: true }),
    ]);
    const pending = await db.from('orders').select('id,payment_status,fulfilment_status,is_manual').not('fulfilment_status', 'in', `(${CLOSED.join(',')})`).then(must);
    return { range, S: summarise(range), week: summarise(week), month: summarise(month), today: summarise(todayO), recent, variants: variants.filter((v) => v.is_published && v.product?.status === 'published'), total: allOrders.count,
      pending: pending.filter((o) => o.is_manual || ['paid', 'partially_refunded'].includes(o.payment_status)).length, awaitingPay: pending.filter((o) => !o.is_manual && o.payment_status === 'pending').length };
  }, [from, to]);
  if (q.loading && !q.data || q.error) return <><h1>Overview</h1><Loading q={q} /></>;
  const { S, variants } = q.data;
  const th = (v) => v.low_stock_threshold ?? v.product.low_stock_threshold ?? 5;
  const low = variants.filter((v) => v.available > 0 && v.available <= th(v)), out = variants.filter((v) => v.available <= 0);
  const days = []; for (let d = from; d <= to && days.length < 366; d = addDays(d, 1)) days.push({ k: d, v: S.byDay[d]?.received || 0 });
  const name = (v) => `${v.product.name}${v.name ? ' — ' + v.name : ''}`;
  return (
    <>
      <h1>Overview</h1><p className="muted">Live figures from your database. "Sales" means money received, net of refunds.</p>
      <div className="stats">
        <div className="stat"><div className="k">Today</div><div className="v">{money(q.data.today.netReceived)}</div><div className="s">{q.data.today.orders} orders</div></div>
        <div className="stat"><div className="k">Last 7 days</div><div className="v">{money(q.data.week.netReceived)}</div><div className="s">{q.data.week.orders} orders</div></div>
        <div className="stat"><div className="k">This month</div><div className="v">{money(q.data.month.netReceived)}</div><div className="s">{q.data.month.orders} orders</div></div>
        <div className="stat"><div className="k">All orders</div><div className="v">{q.data.total}</div><div className="s">{q.data.awaitingPay} awaiting payment</div></div>
        <div className="stat"><div className="k">Pending fulfilment</div><div className="v">{q.data.pending}</div><div className="s"><Link to="/admin/orders">View orders</Link></div></div>
        <div className="stat"><div className="k">Completed (range)</div><div className="v">{S.completed}</div><div className="s">delivered or collected</div></div>
        <div className="stat"><div className="k">Units available</div><div className="v">{variants.reduce((a, v) => a + v.available, 0)}</div><div className="s">{variants.length} published items</div></div>
      </div>
      <div className="panel"><div className="toolbar-adm"><h2 style={{ margin: 0 }}>Sales received</h2><label className="inline small">From <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label><label className="inline small">To <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} /></label>
        {[['7d', 6], ['30d', 29], ['90d', 89]].map(([l, n]) => <button key={l} className="btn ghost sm" onClick={() => { setFrom(addDays(today, -n)); setTo(today); }}>{l}</button>)}</div>
        {S.orders ? <><div className="small muted">Total in range: <b>{money(S.netReceived)}</b> received · {S.orders} orders · product revenue {money(S.productRevenue)} · outstanding {money(S.outstanding)}</div><Bars series={days} /></> : <div className="empty">No sales in this date range yet.</div>}</div>
      <div className="row">
        <div className="panel"><h2>Low stock</h2>{low.length ? <ul style={{ paddingLeft: 18 }}>{low.map((v) => <li key={v.id}>{name(v)} — <b>{v.available}</b> left</li>)}</ul> : <p className="muted">Nothing is running low.</p>}
          <h2 style={{ marginTop: 16 }}>Sold out</h2>{out.length ? <ul style={{ paddingLeft: 18 }}>{out.map((v) => <li key={v.id}>{name(v)}</li>)}</ul> : <p className="muted">Nothing is sold out.</p>}<Link className="btn ghost sm" to="/admin/inventory">Open inventory</Link></div>
        <div className="panel"><h2>Bestsellers (range)</h2>{top(S.byProduct, 6).length ? <table className="tbl"><tbody>{top(S.byProduct, 6).map((p) => <tr key={p.name}><td>{p.name}</td><td className="num">{p.units} sold</td><td className="num">{money(p.revenue)}</td></tr>)}</tbody></table> : <p className="muted">No sales in range.</p>}</div>
      </div>
      <h2>Recent transactions</h2>
      {q.data.recent.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Channel</th><th className="num">Total</th><th>Payment</th><th>Status</th><th>Date</th></tr></thead><tbody>
        {q.data.recent.map((o) => <tr key={o.id} className="click" onClick={() => nav(`/admin/orders/${o.id}`)}><td><Link to={`/admin/orders/${o.id}`}>{o.order_number}</Link></td><td>{o.customer_name}</td><td>{CHANNEL_LABELS[o.channel]}</td><td className="num">{money(o.total)}</td><td><span className={`pill ${payTone(o.payment_status)}`}>{PAY_LABELS[o.payment_status]}</span></td><td>{STATUS_LABELS[o.fulfilment_status]}</td><td>{fmtDateTime(o.sale_date)}</td></tr>)}</tbody></table></div> : <div className="empty">No orders yet. They will appear here as customers check out or you record manual sales.</div>}
    </>
  );
}
