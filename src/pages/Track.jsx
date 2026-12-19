import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useSeo } from '../lib/seo';
import { OrderSummary, Timeline } from './Order';
import { fmtDate } from '../lib/format';

export default function Track() {
  useSeo({ title: 'Track your order', description: 'Track your Tyrem Beauty order with your order number and email address.', noindex: true });
  const [sp] = useSearchParams();
  const [no, setNo] = useState(sp.get('order') || ''), [email, setEmail] = useState('');
  const [res, setRes] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setBusy(true); setErr(null); setRes(null); try { setRes((await api('/api/track-order', { method: 'POST', body: { order_number: no, email } })).order); } catch (x) { setErr(x.message); } setBusy(false); };
  return (
    <div className="wrap section narrow"><h1>Track your order</h1><p className="muted">Enter your order number (e.g. TB-1001) and the email address you used at checkout.</p>
      <form onSubmit={go} className="panel"><div className="row"><div className="field"><label className="f" htmlFor="on">Order number</label><input id="on" type="text" value={no} onChange={(e) => setNo(e.target.value)} required /></div>
        <div className="field"><label className="f" htmlFor="em">Email address</label><input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div></div>
        <button className="btn rose" disabled={busy}>{busy ? 'Checking…' : 'Track order'}</button></form>
      {err && <div className="alert err" role="alert">{err}</div>}
      {res && <><OrderSummary o={res} />
        {(res.courier || res.tracking_number) && <div className="panel"><h2>Dispatch</h2>{res.courier && <p>Courier: <b>{res.courier}</b></p>}{res.tracking_number && <p>Tracking number: <b>{res.tracking_number}</b></p>}{res.dispatched_at && <p>Dispatched: {fmtDate(res.dispatched_at)}</p>}{res.delivery_notes && <p>{res.delivery_notes}</p>}</div>}
        <div className="panel"><h2>Updates</h2><Timeline events={res.events} /></div></>}
    </div>
  );
}
