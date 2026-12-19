import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db, useQuery, must, Loading, Field, useToast, fetchAll } from './ui';
import { adminAction } from '../lib/api';
import { priceFor } from '../../shared/pricing.js';
import { money, CHANNEL_LABELS, lagosYmd, fmtDateTime, PAY_LABELS, payTone } from '../lib/format';
import { Link } from 'react-router-dom';

export default function ManualSales() {
  const nav = useNavigate(), toast = useToast();
  const q = useQuery(async () => ({
    variants: await fetchAll(() => db.from('variants').select('id,name,price_override,available,is_published,is_archived,product:products(id,name,category_id,regular_price,status)').order('created_at')),
    promos: must(await db.from('promotions').select('*, targets:promotion_targets(*)').eq('is_active', true)),
    recent: must(await db.from('orders').select('id,order_number,customer_name,channel,total,amount_paid,payment_status,sale_date').eq('is_manual', true).order('created_at', { ascending: false }).limit(8)) }), []);
  const blank = { customer_name: '', phone: '', email: '', channel: 'whatsapp', sale_date: lagosYmd(), payment_method: 'Bank transfer', payment_status: 'paid', amount_received: '', discount: '', delivery_fee: '', notes: '', address: '' };
  const [f, setF] = useState(blank), [lines, setLines] = useState([]), [pick, setPick] = useState(''), [busy, setBusy] = useState(false), [qv, setQv] = useState('');
  const opts = useMemo(() => (q.data?.variants || []).filter((v) => v.product?.status !== 'archived' && !v.is_archived).map((v) => ({ ...v, label: `${v.product.name}${v.name ? ' — ' + v.name : ''}` })), [q.data]);
  const add = (id) => { const v = opts.find((x) => x.id === id); if (!v || lines.some((l) => l.variant_id === id)) return; const p = priceFor(v, v.product, q.data.promos); setLines([...lines, { variant_id: id, label: v.label, available: v.available, quantity: 1, unit_price: p.price, regular: p.regular, onSale: p.onSale }]); setPick(''); };
  const upd = (i, k, val) => setLines(lines.map((l, n) => (n === i ? { ...l, [k]: val } : l)));
  const sub = lines.reduce((a, l) => a + (Number(l.unit_price) || 0) * (Number(l.quantity) || 0), 0), disc = Number(f.discount) || 0, fee = Number(f.delivery_fee) || 0, total = sub - disc + fee;
  const received = f.payment_status === 'paid' ? (f.amount_received === '' ? total : Number(f.amount_received)) : f.payment_status === 'partially_paid' ? Number(f.amount_received) || 0 : 0;
  const submit = async () => {
    setBusy(true);
    try {
      if (!lines.length) throw new Error('Add at least one item.');
      const r = await adminAction('manual_sale', { sale: { ...f, sale_date: new Date(`${f.sale_date}T12:00:00+01:00`).toISOString(), items: lines.map((l) => ({ variant_id: l.variant_id, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })) } });
      toast(`Sale ${r.order_number} recorded and stock updated`); nav(`/admin/orders/${r.order_id}`);
    } catch (e) { toast(e.message, 'err'); } setBusy(false);
  };
  const s = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (<>
    <h1>Manual sales</h1><p className="muted">Record orders from WhatsApp, Instagram, TikTok, in person or elsewhere. Stock is deducted once, when you save.</p>
    <Loading q={q} />
    {q.data && <>
      <div className="panel"><h2>Customer & channel</h2>
        <div className="row3"><Field label="Customer name"><input type="text" value={f.customer_name} onChange={s('customer_name')} /></Field><Field label="Phone / contact"><input type="tel" value={f.phone} onChange={s('phone')} /></Field><Field label="Email (optional)"><input type="email" value={f.email} onChange={s('email')} /></Field></div>
        <div className="row3"><Field label="Sales channel"><select value={f.channel} onChange={s('channel')}>{Object.entries(CHANNEL_LABELS).filter(([k]) => k !== 'website').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label="Sale date"><input type="date" value={f.sale_date} max={lagosYmd()} onChange={s('sale_date')} /></Field><Field label="Delivery address (optional)"><input type="text" value={f.address} onChange={s('address')} /></Field></div></div>
      <div className="panel"><h2>Items</h2>
        <Field label="Add item"><div className="inline"><input type="search" placeholder="Filter items" value={qv} onChange={(e) => setQv(e.target.value)} style={{ maxWidth: 200 }} aria-label="Filter items" /><select value={pick} onChange={(e) => add(e.target.value)} style={{ flex: 1, minWidth: 220 }}><option value="">Select a product or shade…</option>{opts.filter((o) => o.label.toLowerCase().includes(qv.toLowerCase())).map((o) => <option key={o.id} value={o.id} disabled={o.available <= 0}>{o.label} ({o.available} available){!o.is_published ? ' — unpublished' : ''}</option>)}</select></div></Field>
        {lines.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Selling price (₦)</th><th className="num">Line total</th><th /></tr></thead><tbody>{lines.map((l, i) => <tr key={l.variant_id}><td>{l.label}<div className="muted small">Regular {money(l.regular)}{l.onSale && ' · sale price applied'} · {l.available} available</div></td><td className="num"><input type="number" min="1" max={l.available} value={l.quantity} onChange={(e) => upd(i, 'quantity', e.target.value)} style={{ width: 80 }} aria-label="Quantity" /></td><td className="num"><input type="number" min="0" value={l.unit_price} onChange={(e) => upd(i, 'unit_price', e.target.value)} style={{ width: 110 }} aria-label="Selling price" /></td><td className="num">{money((Number(l.unit_price) || 0) * (Number(l.quantity) || 0))}</td><td><button className="btn ghost sm" onClick={() => setLines(lines.filter((_, n) => n !== i))} aria-label="Remove">✕</button></td></tr>)}</tbody></table></div> : <div className="empty small">No items added yet.</div>}</div>
      <div className="panel"><h2>Payment</h2>
        <div className="row3"><Field label="Discount (₦)"><input type="number" min="0" value={f.discount} onChange={s('discount')} /></Field><Field label="Delivery fee (₦)" help="Recorded separately from product revenue."><input type="number" min="0" value={f.delivery_fee} onChange={s('delivery_fee')} /></Field><Field label="Payment method"><select value={f.payment_method} onChange={s('payment_method')}>{['Cash', 'Bank transfer', 'Online payment', 'Other'].map((x) => <option key={x}>{x}</option>)}</select></Field></div>
        <div className="row"><Field label="Payment status"><select value={f.payment_status} onChange={(e) => setF({ ...f, payment_status: e.target.value, amount_received: '' })}><option value="paid">Paid</option><option value="partially_paid">Partially paid</option><option value="unpaid">Unpaid</option></select></Field>
          {f.payment_status !== 'unpaid' && <Field label="Amount received (₦)" help={f.payment_status === 'paid' ? 'Leave blank for the full total.' : undefined}><input type="number" min="0" value={f.amount_received} onChange={s('amount_received')} /></Field>}</div>
        <Field label="Notes"><textarea value={f.notes} onChange={s('notes')} /></Field>
        <dl className="kv" style={{ maxWidth: 360 }}><dt>Subtotal</dt><dd>{money(sub)}</dd><dt>Discount</dt><dd>−{money(disc)}</dd><dt>Delivery</dt><dd>{money(fee)}</dd><dt><b>Total</b></dt><dd><b>{money(total)}</b></dd><dt>Received</dt><dd>{money(received)}</dd><dt>Outstanding</dt><dd>{money(Math.max(total - received, 0))}</dd></dl>
        <p><button className="btn rose" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Confirm sale & deduct stock'}</button></p></div>
      <h2>Recent manual sales</h2>{q.data.recent.length ? <div className="tbl-wrap"><table className="tbl"><tbody>{q.data.recent.map((o) => <tr key={o.id} className="click" onClick={() => nav(`/admin/orders/${o.id}`)}><td><Link to={`/admin/orders/${o.id}`}>{o.order_number}</Link></td><td>{o.customer_name}</td><td>{CHANNEL_LABELS[o.channel]}</td><td className="num">{money(o.total)}</td><td><span className={`pill ${payTone(o.payment_status)}`}>{PAY_LABELS[o.payment_status]}</span></td><td>{fmtDateTime(o.sale_date)}</td></tr>)}</tbody></table></div> : <div className="empty">No manual sales recorded yet.</div>}</>}
  </>);
}
