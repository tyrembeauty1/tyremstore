import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db, useQuery, must, Loading, Field, Modal, useToast, useConfirm } from './ui';
import { adminAction } from '../lib/api';
import { money, fmtDateTime, STATUS_LABELS, PAY_LABELS, CHANNEL_LABELS, payTone, statusTone, toLagosInput, fromLagosInput } from '../lib/format';

const A = (o) => [o.ship_house_number, o.ship_street, o.ship_area, o.ship_city, o.ship_state].filter(Boolean).join(', ');

export default function Orders() {
  const nav = useNavigate();
  const [f, setF] = useState({ q: '', pay: 'all', ful: 'all', ch: 'all', attention: false }), [page, setPage] = useState(0);
  const PAGE = 30;
  const q = useQuery(async () => {
    let r = db.from('orders').select('id,order_number,customer_name,email,channel,total,amount_paid,payment_status,fulfilment_status,fulfilment_method,sale_date,created_at,needs_attention,is_manual', { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (f.pay !== 'all') r = r.eq('payment_status', f.pay); if (f.ful !== 'all') r = r.eq('fulfilment_status', f.ful); if (f.ch !== 'all') r = r.eq('channel', f.ch); if (f.attention) r = r.eq('needs_attention', true);
    if (f.q.trim()) { const s = f.q.trim().replace(/[,()%]/g, ''); r = r.or(`order_number.ilike.%${s}%,customer_name.ilike.%${s}%,email.ilike.%${s}%,phone.ilike.%${s}%`); }
    const res = await r; if (res.error) throw res.error; return res;
  }, [f.pay, f.ful, f.ch, f.attention, f.q, page]);
  const set = (k, v) => { setF({ ...f, [k]: v }); setPage(0); };
  return (<>
    <h1>Orders</h1><p className="muted">Payment status and fulfilment status are tracked separately.</p>
    <div className="toolbar-adm"><input type="search" placeholder="Order number, name, email, phone" value={f.q} onChange={(e) => set('q', e.target.value)} aria-label="Search orders" style={{ minWidth: 240 }} />
      <select value={f.pay} onChange={(e) => set('pay', e.target.value)} aria-label="Payment status"><option value="all">All payments</option>{Object.entries(PAY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select value={f.ful} onChange={(e) => set('ful', e.target.value)} aria-label="Fulfilment status"><option value="all">All fulfilment</option>{Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select value={f.ch} onChange={(e) => set('ch', e.target.value)} aria-label="Channel"><option value="all">All channels</option>{Object.entries(CHANNEL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <label className="switch small"><input type="checkbox" checked={f.attention} onChange={(e) => set('attention', e.target.checked)} />Needs attention</label></div>
    <Loading q={q} />
    {q.data && (q.data.data.length ? <><div className="tbl-wrap"><table className="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Channel</th><th className="num">Total</th><th>Payment</th><th>Fulfilment</th><th>Date</th></tr></thead><tbody>
      {q.data.data.map((o) => <tr key={o.id} className="click" onClick={() => nav(`/admin/orders/${o.id}`)}><td><b>{o.order_number}</b>{o.needs_attention && <span className="pill red" style={{ marginLeft: 6 }}>!</span>}</td><td>{o.customer_name}<div className="muted small">{o.email}</div></td><td>{CHANNEL_LABELS[o.channel]}</td><td className="num">{money(o.total)}{o.amount_paid < o.total && o.amount_paid > 0 && <div className="muted small">paid {money(o.amount_paid)}</div>}</td><td><span className={`pill ${payTone(o.payment_status)}`}>{PAY_LABELS[o.payment_status]}</span></td><td><span className={`pill ${statusTone(o.fulfilment_status)}`}>{STATUS_LABELS[o.fulfilment_status]}</span></td><td>{fmtDateTime(o.sale_date)}</td></tr>)}</tbody></table></div>
      <div className="inline" style={{ marginTop: 12 }}><button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span className="small muted">Page {page + 1} of {Math.max(1, Math.ceil(q.data.count / PAGE))}</span><button className="btn ghost sm" disabled={(page + 1) * PAGE >= q.data.count} onClick={() => setPage(page + 1)}>Next</button></div></>
      : <div className="empty">No orders match.</div>)}
  </>);
}

export function OrderDetail() {
  const { id } = useParams(), toast = useToast(), confirm = useConfirm();
  const q = useQuery(async () => {
    const [o, items, events, payments, refunds, emails] = await Promise.all([db.from('orders').select('*').eq('id', id).single(), db.from('order_items').select('*').eq('order_id', id), db.from('order_events').select('*').eq('order_id', id).order('created_at', { ascending: false }),
      db.from('payments').select('*').eq('order_id', id).order('created_at', { ascending: false }), db.from('refunds').select('*').eq('order_id', id).order('created_at', { ascending: false }), db.from('email_log').select('id,template,subject,status,error,to_email,created_at').eq('order_id', id).order('created_at', { ascending: false })]);
    return { o: must(o), items: must(items), events: must(events), payments: must(payments), refunds: must(refunds), emails: must(emails) };
  }, [id]);
  const [m, setM] = useState(null), [busy, setBusy] = useState(false), [notes, setNotes] = useState(null);
  const act = async (action, payload, ok = 'Done') => { setBusy(true); try { await adminAction(action, { order_id: id, ...payload }); toast(ok); setM(null); q.reload(); } catch (e) { toast(e.message, 'err'); } setBusy(false); };
  if (!q.data) return <Loading q={q} />;
  const { o, items, events, payments, refunds, emails } = q.data;
  const closed = ['cancelled', 'refunded'].includes(o.fulfilment_status);
  const paidOk = o.is_manual || ['paid', 'partially_refunded'].includes(o.payment_status);
  const next = [];
  if (!closed && paidOk && o.delivery_quote_status !== 'requested' && o.delivery_quote_status !== 'quoted') {
    next.push(['preparing', 'Mark preparing']);
    if (o.fulfilment_method === 'pickup') next.push(['ready_for_pickup', 'Ready for pickup'], ['collected', 'Mark collected']);
    if (o.fulfilment_method === 'own_rider') next.push(['ready_for_own_dispatch', 'Ready for rider'], ['collected', 'Mark collected']);
    if (o.fulfilment_method === 'delivery') next.push(['dispatched', 'Dispatch'], ['delivered', 'Mark delivered']);
  }
  const outstanding = o.total - o.amount_paid;
  return (<>
    <p><Link to="/admin/orders" className="link">← All orders</Link></p>
    <div className="inline" style={{ justifyContent: 'space-between' }}><h1>{o.order_number}</h1><div className="inline"><span className={`pill ${payTone(o.payment_status)}`}>{PAY_LABELS[o.payment_status]}</span><span className={`pill ${statusTone(o.fulfilment_status)}`}>{STATUS_LABELS[o.fulfilment_status]}</span><span className="pill">{CHANNEL_LABELS[o.channel]}</span></div></div>
    {o.needs_attention && <div className="alert err"><b>Needs attention:</b> {o.attention_reason} <button className="link" onClick={() => act('dismiss_attention', {}, 'Cleared')}>Mark as handled</button></div>}
    <div className="panel"><h2>Actions</h2><div className="inline">
      {o.delivery_quote_status === 'requested' || o.delivery_quote_status === 'quoted' && o.payment_status !== 'paid' ? <button className="btn rose" onClick={() => setM({ t: 'quote', fee: o.delivery_quote_status === 'quoted' ? o.delivery_fee : '' })}>{o.delivery_quote_status === 'quoted' ? 'Change delivery fee' : 'Enter delivery fee & send payment link'}</button> : null}
      {next.map(([s, l]) => <button key={s} className="btn ghost" onClick={() => s === 'dispatched' ? setM({ t: 'dispatch', courier: o.courier || '', tracking: o.tracking_number || '', date: toLagosInput(new Date().toISOString()), notes: o.delivery_notes || '' }) : act('set_fulfilment', { status: s }, `Marked ${STATUS_LABELS[s].toLowerCase()}`)} disabled={busy}>{l}</button>)}
      {o.is_manual && !closed && outstanding > 0 && <button className="btn rose" onClick={() => setM({ t: 'pay', amount: outstanding, method: 'Cash', note: '' })}>Record payment</button>}
      {o.is_manual && !closed && <button className="btn ghost" onClick={() => setM({ t: 'amounts', discount: o.manual_discount_total, fee: o.delivery_fee })}>Correct discount / delivery</button>}
      {o.amount_paid > o.refunded_total && <button className="btn ghost" onClick={() => setM({ t: 'refund', amount: o.amount_paid - o.refunded_total, reason: '', restock: {} })}>Record refund</button>}
      {!closed && <button className="btn danger" onClick={() => setM({ t: 'cancel', reason: '', restock: true })}>Cancel order</button>}
    </div>{!paidOk && !o.is_manual && <p className="muted small" style={{ marginTop: 10 }}>Fulfilment actions unlock once Paystack confirms payment.</p>}</div>

    <div className="row">
      <div className="panel"><h2>Customer</h2><dl className="kv"><dt>Name</dt><dd>{o.customer_name}</dd><dt>Email</dt><dd>{o.email ? <a href={`mailto:${o.email}`}>{o.email}</a> : '—'}</dd><dt>Phone</dt><dd>{o.phone ? <a href={`tel:${o.phone}`}>{o.phone}</a> : '—'}</dd>{o.customer_notes && <><dt>Order notes</dt><dd>{o.customer_notes}</dd></>}</dl></div>
      <div className="panel"><h2>Delivery</h2><dl className="kv"><dt>Method</dt><dd>{{ delivery: 'Home delivery', pickup: 'Self pickup', own_rider: 'Customer’s own dispatch rider' }[o.fulfilment_method]}</dd>
        {o.fulfilment_method === 'delivery' && <><dt>Address</dt><dd>{A(o) || '—'}{o.ship_landmark && <div className="muted">Landmark: {o.ship_landmark}</div>}</dd><dt>Recipient phone</dt><dd>{o.recipient_phone || '—'}</dd><dt>Estimate</dt><dd>{o.est_days_min ? `${o.est_days_min} to ${o.est_days_max} working days` : '—'}</dd><dt>Courier</dt><dd>{o.courier || '—'}</dd><dt>Tracking no.</dt><dd>{o.tracking_number || '—'}</dd><dt>Dispatched</dt><dd>{o.dispatched_at ? fmtDateTime(o.dispatched_at) : '—'}</dd></>}
        {o.delivery_quote_status !== 'none' && <><dt>Quotation</dt><dd>{{ requested: 'Customer requested a quotation', quoted: 'Quoted — awaiting payment', paid: 'Quoted and paid' }[o.delivery_quote_status]}</dd></>}</dl></div></div>

    <div className="panel"><h2>Items</h2><div className="tbl-wrap"><table className="tbl"><thead><tr><th>Item</th><th className="num">Regular</th><th className="num">Charged</th><th className="num">Qty</th><th className="num">Total</th></tr></thead><tbody>
      {items.map((i) => <tr key={i.id}><td>{i.product_name}{i.variant_name && ` — ${i.variant_name}`}{i.promotion_name && <div className="muted small">Sale: {i.promotion_name}</div>}</td><td className="num">{money(i.unit_price_regular)}</td><td className="num">{money(i.unit_price)}</td><td className="num">{i.quantity}</td><td className="num">{money(i.line_total)}</td></tr>)}</tbody></table></div>
      <dl className="kv" style={{ marginTop: 14, maxWidth: 380 }}><dt>Subtotal</dt><dd>{money(o.subtotal)}</dd>{o.sale_discount_total > 0 && <><dt>Sale savings (included)</dt><dd>{money(o.sale_discount_total)}</dd></>}<dt>Discount{o.code && ` (${o.code})`}</dt><dd>−{money(o.discount_total)}</dd><dt>Delivery fee</dt><dd>{money(o.delivery_fee)}</dd><dt><b>Total</b></dt><dd><b>{money(o.total)}</b></dd><dt>Amount received</dt><dd>{money(o.amount_paid)}</dd>{o.refunded_total > 0 && <><dt>Refunded</dt><dd>−{money(o.refunded_total)}</dd></>}{outstanding > 0 && !closed && <><dt>Outstanding</dt><dd><b>{money(outstanding)}</b></dd></>}</dl></div>

    <div className="row">
      <div className="panel"><h2>Payments</h2>{payments.length ? payments.map((p) => <div key={p.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><b>{money(p.amount)}</b> · {p.provider === 'paystack' ? 'Paystack' : p.method || 'Manual'} · <span className={`pill ${p.status === 'success' ? 'green' : p.status === 'pending' ? 'amber' : 'red'}`}>{p.status}</span><div className="muted small">{p.reference} · {fmtDateTime(p.paid_at || p.created_at)}{p.note && ` · ${p.note}`}</div></div>) : <p className="muted">No payments recorded.</p>}
        {refunds.length > 0 && <><h3 style={{ marginTop: 16 }}>Refunds</h3>{refunds.map((r) => <div key={r.id} className="small" style={{ padding: '6px 0' }}>{money(r.amount)} · {fmtDateTime(r.created_at)}{r.restocked && ' · restocked'}{r.reason && ` · ${r.reason}`}</div>)}</>}</div>
      <div className="panel"><h2>Notes</h2><Field label="Delivery note (customer can see this when tracking)"><textarea defaultValue={o.delivery_notes || ''} onChange={(e) => setNotes({ ...notes, delivery_notes: e.target.value })} /></Field><Field label="Internal note (private)"><textarea defaultValue={o.internal_notes || ''} onChange={(e) => setNotes({ ...notes, internal_notes: e.target.value })} /></Field>
        <button className="btn ghost sm" disabled={!notes} onClick={async () => { await act('update_order', { fields: notes }, 'Notes saved'); setNotes(null); }}>Save notes</button></div></div>

    <div className="row"><div className="panel"><h2>Order history</h2>{events.map((e) => <div key={e.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>{e.message}{e.is_public && <span className="pill" style={{ marginLeft: 6 }}>customer sees</span>}<div className="muted small">{fmtDateTime(e.created_at)} · {e.actor}</div></div>)}</div>
      <div className="panel"><h2>Emails</h2>{emails.length ? emails.map((e) => <div key={e.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><b>{e.subject}</b><div className="small muted">to {e.to_email} · {fmtDateTime(e.created_at)}</div><span className={`pill ${e.status === 'sent' ? 'green' : e.status === 'failed' ? 'red' : 'amber'}`}>{e.status}</span>{e.status === 'failed' && <> <span className="small err">{e.error}</span> <button className="btn ghost sm" onClick={async () => { try { await adminAction('retry_email', { log_id: e.id }); toast('Email sent'); } catch (x) { toast(x.message, 'err'); } q.reload(); }}>Retry</button></>}</div>) : <p className="muted">No emails sent for this order.</p>}</div></div>

    {m?.t === 'quote' && <Modal title="Delivery fee" onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Cancel</button><button className="btn rose" disabled={busy || m.fee === ''} onClick={() => act('set_delivery_quote', { fee: m.fee }, 'Payment link sent to customer')}>Send payment request</button></>}>
      <p>Deliver to: <b>{A(o)}</b></p><Field label="Delivery fee (₦)" help={`The customer will be emailed a secure link to pay ${money(o.subtotal - o.discount_total)} for products plus this fee in one payment.`}><input type="number" min="0" value={m.fee} onChange={(e) => setM({ ...m, fee: e.target.value })} autoFocus /></Field></Modal>}
    {m?.t === 'dispatch' && <Modal title="Dispatch order" onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Cancel</button><button className="btn rose" disabled={busy} onClick={() => act('set_fulfilment', { status: 'dispatched', courier: m.courier, tracking_number: m.tracking, dispatched_at: fromLagosInput(m.date), delivery_notes: m.notes }, 'Dispatched — customer emailed')}>Mark dispatched</button></>}>
      <Field label="Courier"><input type="text" value={m.courier} onChange={(e) => setM({ ...m, courier: e.target.value })} /></Field><Field label="Tracking number"><input type="text" value={m.tracking} onChange={(e) => setM({ ...m, tracking: e.target.value })} /></Field>
      <Field label="Dispatch date & time (Lagos)"><input type="datetime-local" value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} /></Field><Field label="Delivery note for the customer (optional)"><textarea value={m.notes} onChange={(e) => setM({ ...m, notes: e.target.value })} /></Field></Modal>}
    {m?.t === 'pay' && <Modal title="Record payment" onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Cancel</button><button className="btn rose" disabled={busy} onClick={() => act('manual_payment', { amount: m.amount, method: m.method, note: m.note }, 'Payment recorded')}>Save payment</button></>}>
      <p className="muted small">Outstanding: {money(outstanding)}. Recording a payment never changes stock.</p><div className="row"><Field label="Amount (₦)"><input type="number" min="1" max={outstanding} value={m.amount} onChange={(e) => setM({ ...m, amount: e.target.value })} /></Field><Field label="Method"><select value={m.method} onChange={(e) => setM({ ...m, method: e.target.value })}>{['Cash', 'Bank transfer', 'Online payment', 'Other'].map((x) => <option key={x}>{x}</option>)}</select></Field></div><Field label="Note"><input type="text" value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} /></Field></Modal>}
    {m?.t === 'amounts' && <Modal title="Correct discount / delivery fee" onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Cancel</button><button className="btn rose" disabled={busy} onClick={() => act('edit_manual_amounts', { discount: m.discount, delivery_fee: m.fee }, 'Updated')}>Save</button></>}>
      <p className="muted small">To change items or quantities, cancel this sale (stock is returned) and record it again.</p><div className="row"><Field label="Discount (₦)"><input type="number" min="0" value={m.discount} onChange={(e) => setM({ ...m, discount: e.target.value })} /></Field><Field label="Delivery fee (₦)"><input type="number" min="0" value={m.fee} onChange={(e) => setM({ ...m, fee: e.target.value })} /></Field></div></Modal>}
    {m?.t === 'cancel' && <Modal title="Cancel this order?" onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Keep order</button><button className="btn danger" disabled={busy} onClick={() => act('cancel_order', { reason: m.reason, restock: m.restock }, 'Order cancelled')}>Cancel order</button></>}>
      {o.amount_paid > o.refunded_total && <div className="alert warn">The customer has paid {money(o.amount_paid - o.refunded_total)}. Cancelling does not refund them — record the refund afterwards once you have returned the money.</div>}
      <Field label="Reason (shown to the customer)"><input type="text" value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} /></Field>
      {o.stock_state === 'deducted' && <label className="check"><input type="checkbox" checked={m.restock} onChange={(e) => setM({ ...m, restock: e.target.checked })} />Return the items to stock (untick if they can't be resold)</label>}</Modal>}
    {m?.t === 'refund' && <Modal title="Record a refund" wide onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Cancel</button><button className="btn rose" disabled={busy} onClick={() => act('record_refund', { amount: m.amount, reason: m.reason, restock: Object.entries(m.restock).filter(([, n]) => Number(n) > 0).map(([order_item_id, quantity]) => ({ order_item_id, quantity: Number(quantity) })) }, 'Refund recorded')}>Record refund</button></>}>
      <p className="muted small">Only record refunds you have actually paid out. Refunds are never approved automatically.</p>
      <div className="row"><Field label="Amount refunded (₦)" help={`Up to ${money(o.amount_paid - o.refunded_total)}`}><input type="number" min="1" value={m.amount} onChange={(e) => setM({ ...m, amount: e.target.value })} /></Field><Field label="Reason"><input type="text" value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} /></Field></div>
      {o.stock_state === 'deducted' && <><b>Restock returned items (only if suitable for resale)</b>{items.map((i) => <div key={i.id} className="inline" style={{ margin: '8px 0' }}><span style={{ flex: 1 }}>{i.product_name}{i.variant_name && ` — ${i.variant_name}`} <span className="muted small">(bought {i.quantity}, restocked {i.restocked_qty})</span></span><input type="number" min="0" max={i.quantity - i.restocked_qty} style={{ width: 80 }} value={m.restock[i.id] || ''} placeholder="0" onChange={(e) => setM({ ...m, restock: { ...m.restock, [i.id]: e.target.value } })} aria-label={`Units to restock for ${i.product_name}`} /></div>)}</>}</Modal>}
  </>);
}
