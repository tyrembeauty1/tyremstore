import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { useStore } from '../lib/store';
import { useSeo } from '../lib/seo';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { STATES, isLagos } from '../../shared/nigeria.js';
import { timelineText } from '../../shared/delivery.js';
import { Empty, Spinner } from '../components/bits';
import { PREVIEW } from '../lib/preview-flag';

const KEY = 'tyrem-checkout-v1';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };

export default function Checkout() {
  useSeo({ title: 'Checkout', noindex: true });
  const { loading, fulfilment: ful, settings, rates, categories } = useStore();
  const { lines, items, clear } = useCart();
  const saved = useMemo(load, []);
  const [c, setC] = useState({ name: '', email: '', phone: '', notes: '', ...saved.c });
  const [method, setMethod] = useState(saved.method || 'delivery');
  const [a, setA] = useState({ state: '', city: '', area: '', street: '', house_number: '', landmark: '', recipient_phone: '', ...saved.a });
  const [codeInput, setCodeInput] = useState(''), [code, setCode] = useState('');
  const [priced, setPriced] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null), [done, setDone] = useState(null), [pricing, setPricing] = useState(false);
  const closed = settings.store_status?.closed;

  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify({ c: { ...c, notes: '' }, a, method })); } catch {} }, [c, a, method]);
  useEffect(() => { document.body.classList.add('checkout'); return () => document.body.classList.remove('checkout'); }, []);

  const avail = { delivery: ful.home_delivery_enabled !== false, pickup: ful.pickup_enabled !== false, own_rider: ful.own_rider_enabled !== false };
  useEffect(() => { if (!avail[method]) setMethod(['delivery', 'pickup', 'own_rider'].find((m) => avail[m]) || 'delivery'); }, [ful]);

  // authoritative price from the server whenever the bag, code or destination changes
  const timer = useRef();
  const payload = useMemo(() => ({ items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })), code: code || undefined, fulfilment: { method, state: a.state, city: a.city, area: a.area } }), [items, code, method, a.state, a.city, a.area]);
  useEffect(() => {
    if (!items.length) return;
    clearTimeout(timer.current); setPricing(true);
    timer.current = setTimeout(async () => {
      try { setPriced(await api('/api/price-cart', { method: 'POST', body: payload })); setError(null); }
      catch (e) { setError(e.message); setPriced(null); } finally { setPricing(false); }
    }, 350);
    return () => clearTimeout(timer.current);
  }, [payload, rates]);

  const cityOptions = useMemo(() => [...new Set(rates.filter((r) => r.state === a.state && r.city).map((r) => r.city))], [rates, a.state]);
  const areaOptions = useMemo(() => [...new Set(rates.filter((r) => r.state === a.state && r.city?.toLowerCase() === a.city.trim().toLowerCase() && r.area).map((r) => r.area))], [rates, a.state, a.city]);

  if (loading) return <Spinner />;
  if (done) return (
    <div className="wrap section narrow"><div className="alert ok"><h2>Quotation request received</h2>
      <p>Thank you, {c.name.split(' ')[0]}. We'll confirm the delivery fee for your location and email a secure payment link to <b>{c.email}</b>.</p>
      <p>Your reference: <b>{done.order_number}</b>. No payment has been taken.</p>{PREVIEW && <p><b>Prototype:</b> nothing was actually sent. On the live site this request reaches you and the customer by email.</p>}</div>
      <Link className="btn" to="/track">Track your order</Link></div>);
  if (!lines.length) return <div className="wrap section"><Empty><h2>Your bag is empty</h2><Link className="btn" to="/shop">Start shopping</Link></Empty></div>;

  const d = priced?.delivery, needQuote = method === 'delivery' && d?.status === 'quote', unavailable = method === 'delivery' && d?.status === 'unavailable';
  const setCf = (k) => (e) => setC({ ...c, [k]: e.target.value }), setAf = (k) => (e) => setA({ ...a, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const out = await api('/api/checkout', { method: 'POST', body: { ...payload, customer: c, fulfilment: { method, address: method === 'delivery' ? a : undefined } } });
      if (out.quote_requested) { clear(); sessionStorage.removeItem(KEY); setDone(out); window.scrollTo(0, 0); }
      else window.location.assign(out.authorization_url);
    } catch (err) { setError(err.message); setBusy(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
  const hrs = ful.pickup_hours || { open: '08:00', close: '18:00' };
  const fmtH = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''}:00 ${h < 12 ? 'am' : 'pm'}`.replace(':00:00', ':00'); };

  return (
    <div className="wrap"><h1 style={{ paddingTop: 32, fontSize: '2.4rem' }}>Checkout</h1>
      {closed && <div className="alert warn">{settings.store_status.message || 'The store is temporarily closed. Please check back soon.'}</div>}
      {error && <div className="alert err" role="alert">{error}</div>}
      <form onSubmit={submit} className="two-col" noValidate={false}>
        <div>
          <section className="panel"><h2>Your details</h2>
            <div className="field"><label className="f" htmlFor="name">Full name</label><input id="name" type="text" autoComplete="name" required value={c.name} onChange={setCf('name')} /></div>
            <div className="row"><div className="field"><label className="f" htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={c.email} onChange={setCf('email')} /><div className="help">Your receipt and order updates are sent here.</div></div>
              <div className="field"><label className="f" htmlFor="phone">Phone number</label><input id="phone" type="tel" autoComplete="tel" required value={c.phone} onChange={setCf('phone')} /></div></div>
          </section>

          <section className="panel"><h2>How would you like to receive your order?</h2>
            {[['delivery', 'Home delivery', 'We deliver to your address.'], ['pickup', 'Self pickup', `Free. Pickup hours ${fmtH(hrs.open)} to ${fmtH(hrs.close)}. We email you when your order is ready, with the pickup address.`], ['own_rider', 'Send my own dispatch rider', 'No delivery fee. We email you collection instructions and the pickup address when your order is ready.']].map(([v, t, s]) => (
              <label key={v} className={`radio-card${method === v ? ' on' : ''}${avail[v] ? '' : ' off'}`}><input type="radio" name="method" value={v} checked={method === v} disabled={!avail[v]} onChange={() => setMethod(v)} /><span><b>{t}</b><br /><span className="muted small">{avail[v] ? s : 'Currently unavailable.'}</span></span></label>))}

            {method === 'delivery' && <div style={{ marginTop: 18 }}>
              <div className="row"><div className="field"><label className="f" htmlFor="state">State</label><select id="state" required value={a.state} onChange={setAf('state')}><option value="">Select state</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
                <div className="field"><label className="f" htmlFor="city">City or town</label><input id="city" type="text" list="cities" required autoComplete="address-level2" value={a.city} onChange={setAf('city')} /><datalist id="cities">{cityOptions.map((x) => <option key={x} value={x} />)}</datalist></div></div>
              <div className="row"><div className="field"><label className="f" htmlFor="area">Delivery area</label><input id="area" type="text" list="areas" value={a.area} onChange={setAf('area')} placeholder="e.g. neighbourhood or district" /><datalist id="areas">{areaOptions.map((x) => <option key={x} value={x} />)}</datalist></div>
                <div className="field"><label className="f" htmlFor="rphone">Recipient phone number</label><input id="rphone" type="tel" required value={a.recipient_phone} onChange={setAf('recipient_phone')} placeholder={c.phone || ''} /></div></div>
              <div className="row"><div className="field"><label className="f" htmlFor="street">Street address</label><input id="street" type="text" required autoComplete="address-line1" value={a.street} onChange={setAf('street')} /></div>
                <div className="field"><label className="f" htmlFor="house">House number</label><input id="house" type="text" value={a.house_number} onChange={setAf('house_number')} /></div></div>
              <div className="field"><label className="f" htmlFor="landmark">Landmark (optional)</label><input id="landmark" type="text" value={a.landmark} onChange={setAf('landmark')} /></div>

              {a.state && d && d.status !== 'incomplete' && (
                d.status === 'ok' ? <div className="alert info" role="status"><b>Delivery: {d.fee === 0 ? (d.label || 'Free') : money(d.fee)}</b>{d.free && d.regularFee ? <> (usually <s>{money(d.regularFee)}</s>)</> : null}<br />Estimated delivery within {timelineText(d.minDays, d.maxDays)} {d.isLagos ? '(within Lagos)' : '(outside Lagos)'}.</div>
                : d.status === 'quote' ? <div className="alert warn" role="status"><b>A delivery quotation is needed for this location.</b><br />We haven't set a fee for {a.city || a.state} yet. Submit a quotation request below. We'll confirm the fee and email you a secure link to pay for your products and delivery together. Estimated delivery: {timelineText(d.minDays, d.maxDays)}.</div>
                : <div className="alert err" role="alert">{d.reason}</div>)}
              {!a.state && <p className="help">Select your state to see the delivery fee and timeline.</p>}
            </div>}
            {method === 'pickup' && <div className="alert info">Pickup is free. We will email you as soon as your order is ready, and share the pickup address then.</div>}
            {method === 'own_rider' && <div className="alert info">No delivery fee. Once your order is ready we'll email the pickup address and instructions for your rider.</div>}
          </section>

          <section className="panel"><h2>Order notes <span className="muted small">(optional)</span></h2><textarea value={c.notes} onChange={setCf('notes')} maxLength={500} aria-label="Order notes" /></section>
        </div>

        <aside className="summary" aria-label="Order summary"><h2 style={{ fontSize: '1.5rem' }}>Order summary</h2>
          {(priced?.lines || lines.map((l) => ({ variant_id: l.variant_id, product_name: l.product.name, variant_name: l.variant.name, quantity: l.quantity, unit_price: l.price.price, unit_regular: l.price.regular, line_total: l.line_total, onSale: l.price.onSale }))).map((l) => (
            <div className="r" key={l.variant_id}><span>{l.product_name}{l.variant_name ? ` — ${l.variant_name}` : ''} × {l.quantity}{l.onSale && <><br /><s className="muted small">{money(l.unit_regular * l.quantity)}</s></>}</span><span>{money(l.line_total)}</span></div>))}
          <div className="field" style={{ marginTop: 14 }}><label className="f" htmlFor="code">Discount code</label>
            <div className="inline"><input id="code" type="text" value={codeInput} onChange={(e) => setCodeInput(e.target.value.toUpperCase())} style={{ flex: 1 }} /><button type="button" className="btn ghost sm" onClick={() => setCode(codeInput.trim())}>Apply</button></div>
            {priced?.codeError && code && <div className="err">{priced.codeError}</div>}
            {priced?.code && <div className="help" style={{ color: '#14532d' }}>Code {priced.code} applied. <button type="button" className="link" onClick={() => { setCode(''); setCodeInput(''); }}>Remove</button></div>}</div>
          {priced && <>
            {priced.saleDiscount > 0 && <div className="r" style={{ color: 'var(--rose-text)' }}><span>Sale savings</span><span>−{money(priced.saleDiscount)}</span></div>}
            <div className="r"><span>Subtotal</span><span>{money(priced.subtotal)}</span></div>
            {priced.codeDiscount > 0 && <div className="r"><span>Discount ({priced.code})</span><span>−{money(priced.codeDiscount)}</span></div>}
            <div className="r"><span>Delivery</span><span>{method !== 'delivery' ? 'No fee' : d?.status === 'ok' ? (d.fee ? money(d.fee) : 'Free') : needQuote ? 'Quotation needed' : 'Select state'}</span></div>
            <div className="r total"><span>{needQuote ? 'Products total' : 'Total to pay'}</span><span>{money(priced.total)}</span></div></>}
          {pricing && !priced && <Spinner />}
          <div style={{ marginTop: 16 }}>
            <button className="btn rose block" type="submit" disabled={busy || closed || unavailable || !priced || (method === 'delivery' && !a.state)}>
              {busy ? 'Please wait…' : needQuote ? 'Request delivery quotation' : `Pay ${priced ? money(priced.total) : ''} securely`}</button>
            <p className="help center">{needQuote ? 'No payment is taken until you receive and accept the delivery fee.' : 'You will be taken to Paystack to pay securely in naira.'}</p>
          </div>
          <p className="center small"><Link className="link" to="/bag">Edit bag</Link></p>
        </aside>
      </form>
    </div>
  );
}
