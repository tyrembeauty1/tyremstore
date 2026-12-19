import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCart } from '../lib/cart';
import { useSeo } from '../lib/seo';
import { money, fmtDateTime, STATUS_LABELS } from '../lib/format';
import { Spinner } from '../components/bits';
import { timelineText } from '../../shared/delivery.js';

export function OrderSummary({ o }) {
  return (
    <div className="panel">
      <div className="inline" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Order {o.order_number}</h2><span className="pill">{STATUS_LABELS[o.fulfilment_status]}</span></div>
      <div style={{ margin: '14px 0' }}>{o.items.map((i, n) => <div className="r" key={n} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--line)' }}><span>{i.product_name}{i.variant_name ? ` — ${i.variant_name}` : ''} × {i.quantity}</span><span>{money(i.line_total)}</span></div>)}</div>
      <div className="r" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span>{money(o.subtotal)}</span></div>
      {o.discount_total > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Discount</span><span>−{money(o.discount_total)}</span></div>}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Delivery</span><span>{o.fulfilment_method === 'delivery' ? (o.delivery_fee ? money(o.delivery_fee) : o.delivery_quote_status === 'requested' ? 'Awaiting quotation' : 'Free') : 'No fee'}</span></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.15rem', marginTop: 8 }}><span>Total</span><span>{money(o.total)}</span></div>
      {o.est_days_min && o.fulfilment_method === 'delivery' && <p className="muted small" style={{ marginTop: 12 }}>Estimated delivery: {timelineText(o.est_days_min, o.est_days_max)}</p>}
    </div>
  );
}

export function Timeline({ events }) {
  if (!events?.length) return null;
  return <ol className="timeline">{events.map((e, i) => <li key={i}><b>{e.message}</b><div className="muted small">{fmtDateTime(e.created_at)}</div></li>)}</ol>;
}

/** Paystack callback landing page. The browser callback alone never marks an order paid — the server verifies with Paystack. */
export function Confirmation() {
  useSeo({ title: 'Order confirmation', noindex: true });
  const [sp] = useSearchParams();
  const order = sp.get('order'), t = sp.get('t'), reference = sp.get('reference') || sp.get('trxref');
  const { clear } = useCart();
  const [state, setState] = useState({ loading: true }), [retrying, setRetrying] = useState(false);
  useEffect(() => {
    let stop = false, tries = 0;
    const run = async () => {
      try {
        const r = await api(`/api/order-status?order=${encodeURIComponent(order)}&t=${encodeURIComponent(t)}${reference ? `&reference=${encodeURIComponent(reference)}` : ''}`);
        if (stop) return;
        setState({ loading: false, ...r });
        if (r.order.payment_status === 'paid') { clear(); try { sessionStorage.removeItem('tyrem-checkout-v1'); } catch {} }
        else if (r.verification === 'pending' && tries++ < 6) setTimeout(run, 4000);
      } catch (e) { if (!stop) setState({ loading: false, error: e.message }); }
    };
    run(); return () => { stop = true; };
  }, [order, t, reference]);
  const retry = async () => { setRetrying(true); try { const r = await api('/api/pay-order', { method: 'POST', body: { order_number: order, token: t } }); window.location.assign(r.authorization_url); } catch (e) { setState((s) => ({ ...s, error: e.message })); setRetrying(false); } };
  if (state.loading) return <div className="wrap section center"><Spinner /><p>Confirming your payment…</p></div>;
  if (state.error && !state.order) return <div className="wrap section narrow"><div className="alert err">{state.error}</div><Link className="btn" to="/">Home</Link></div>;
  const o = state.order, paid = o.payment_status === 'paid';
  return (
    <div className="wrap section narrow">
      {paid ? <div className="alert ok"><h1 style={{ fontSize: '2.2rem' }}>Thank you, {o.customer_first_name}!</h1><p>Your payment was confirmed. A receipt is on its way to your email.</p></div>
        : o.payment_status === 'failed' ? <div className="alert err"><h2>Payment unsuccessful</h2><p>Your payment didn't go through and you have not been charged for this order.</p></div>
        : <div className="alert warn"><h2>We haven't received your payment yet</h2><p>If you completed payment, it can take a minute to confirm — this page will update. Otherwise you can try again.</p></div>}
      {state.error && <div className="alert err">{state.error}</div>}
      <OrderSummary o={o} />
      {!paid && o.fulfilment_status !== 'cancelled' && <button className="btn rose" onClick={retry} disabled={retrying}>{retrying ? 'Please wait…' : 'Try payment again'}</button>}
      {paid && <><div className="panel"><h2>What happens next</h2><Timeline events={o.events} />
        {o.fulfilment_method === 'pickup' && <p>We'll email you when your order is ready for pickup, with the pickup address and hours.</p>}
        {o.fulfilment_method === 'own_rider' && <p>We'll email you collection instructions and the pickup address when your order is ready for your rider.</p>}</div>
        <Link className="btn" to={`/track?order=${o.order_number}`}>Track your order</Link></>}
    </div>
  );
}

/** Secure payment link emailed after a delivery quotation. */
export function PayLink() {
  useSeo({ title: 'Complete your payment', noindex: true });
  const { order } = useParams(); const [sp] = useSearchParams(); const t = sp.get('t');
  const [state, setState] = useState({ loading: true }), [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/order-status?order=${encodeURIComponent(order)}&t=${encodeURIComponent(t || '')}`).then((r) => setState({ ...r })).catch((e) => setState({ error: e.message })); }, [order, t]);
  const pay = async () => { setBusy(true); try { const r = await api('/api/pay-order', { method: 'POST', body: { order_number: order, token: t } }); window.location.assign(r.authorization_url); } catch (e) { setState((s) => ({ ...s, error: e.message })); setBusy(false); } };
  if (!state.order && !state.error) return <Spinner />;
  if (!state.order) return <div className="wrap section narrow"><div className="alert err">{state.error}</div></div>;
  const o = state.order;
  return (
    <div className="wrap section narrow"><h1>Complete your payment</h1>
      {state.error && <div className="alert err">{state.error}</div>}
      <OrderSummary o={o} />
      {o.payment_status === 'paid' ? <div className="alert ok">This order has already been paid. Thank you!</div>
        : o.delivery_quote_status === 'requested' ? <div className="alert info">We're still confirming your delivery fee. We'll email you when it's ready.</div>
        : o.fulfilment_status === 'cancelled' ? <div className="alert err">This order was cancelled.</div>
        : <button className="btn rose block" onClick={pay} disabled={busy}>{busy ? 'Please wait…' : `Pay ${money(o.total)} securely`}</button>}
    </div>
  );
}
