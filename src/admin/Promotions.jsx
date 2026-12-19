import { useState } from 'react';
import { db, useQuery, must, Loading, Field, Switch, Modal, useConfirm, useToast, ImageField } from './ui';
import { money, fmtDateTime, toLagosInput, fromLagosInput } from '../lib/format';
import { isPromoLive } from '../../shared/pricing.js';

const status = (p) => { const n = new Date(); if (!p.is_active) return ['Off', 'grey']; if (p.starts_at && new Date(p.starts_at) > n) return ['Scheduled', 'amber']; if (p.ends_at && new Date(p.ends_at) <= n) return ['Ended', 'grey']; return ['Live', 'green']; };
const describe = (p) => (p.kind === 'percent' ? `${p.value}% off` : p.kind === 'fixed' ? `${money(p.value)} off` : 'Custom prices');

function Campaign({ promo, catalog, onClose, onSaved }) {
  const toast = useToast();
  const [p, setP] = useState(promo.id ? { ...promo } : { name: '', kind: 'percent', value: '', scope: 'all', is_active: false, show_countdown: false, banner_enabled: false, banner_title: '', banner_text: '', banner_image_url: '', starts_at: null, ends_at: null });
  const [targets, setTargets] = useState((promo.targets || []).map((t) => ({ ...t })));
  const [add, setAdd] = useState(''), [busy, setBusy] = useState(false);
  const nameOf = (t) => t.category_id ? `Category: ${catalog.cats.find((c) => c.id === t.category_id)?.name}` : t.product_id ? `Product: ${catalog.products.find((c) => c.id === t.product_id)?.name}` : `Shade: ${catalog.variants.find((c) => c.id === t.variant_id)?.label}`;
  const addTarget = (v) => { if (!v) return; const [k, id] = v.split(':'); const key = `${k}_id`; if (targets.some((t) => t[key] === id)) return; setTargets([...targets, { [key]: id, custom_price: '' }]); setAdd(''); };
  const save = async () => {
    setBusy(true);
    try {
      if (!p.name.trim()) throw new Error('Name the campaign.');
      if (p.kind === 'percent' && !(p.value >= 1 && p.value <= 100)) throw new Error('Percentage must be between 1 and 100.');
      if (p.kind === 'fixed' && !(p.value > 0)) throw new Error('Enter the amount off.');
      if (p.kind === 'price' && p.scope === 'all') throw new Error('Custom prices need selected products or shades (a price can’t apply to everything).');
      if (p.scope === 'selected' && !targets.length) throw new Error('Choose what the campaign applies to.');
      if (p.kind === 'price' && targets.some((t) => !(Number(t.custom_price) >= 0) || t.custom_price === '')) throw new Error('Enter a promotional price for every selected item.');
      if (p.starts_at && p.ends_at && new Date(p.ends_at) <= new Date(p.starts_at)) throw new Error('The end must be after the start.');
      const { targets: _t, id, created_at, updated_at, ...row } = p; row.value = p.kind === 'price' ? 0 : Math.round(Number(p.value));
      const saved = must(id ? await db.from('promotions').update(row).eq('id', id).select('id').single() : await db.from('promotions').insert(row).select('id').single());
      must(await db.from('promotion_targets').delete().eq('promotion_id', saved.id));
      if (p.scope === 'selected') must(await db.from('promotion_targets').insert(targets.map((t) => ({ promotion_id: saved.id, product_id: t.product_id || null, category_id: t.category_id || null, variant_id: t.variant_id || null, custom_price: p.kind === 'price' ? Math.round(Number(t.custom_price)) : null }))));
      toast('Campaign saved'); onSaved();
    } catch (e) { toast(e.message, 'err'); } setBusy(false);
  };
  return <Modal title={promo.id ? 'Edit campaign' : 'New campaign'} wide onClose={onClose} actions={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn rose" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save campaign'}</button></>}>
    <Field label="Campaign name"><input type="text" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
    <div className="row3"><Field label="Discount type"><select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value })}><option value="percent">Percentage off</option><option value="fixed">Fixed amount off</option><option value="price">Custom promotional price</option></select></Field>
      {p.kind !== 'price' && <Field label={p.kind === 'percent' ? 'Percent off' : 'Naira off each'}><input type="number" min="1" value={p.value} onChange={(e) => setP({ ...p, value: e.target.value })} /></Field>}
      <Field label="Applies to"><select value={p.scope} onChange={(e) => setP({ ...p, scope: e.target.value })}><option value="all">All products</option><option value="selected">Selected categories, products or shades</option></select></Field></div>
    {p.scope === 'selected' && <Field label="Selected items" help={p.kind === 'price' ? 'Set the promotional price for each.' : 'The most specific match (shade, then product, then category) is used.'}>
      <select value={add} onChange={(e) => addTarget(e.target.value)}><option value="">Add category, product or shade…</option><optgroup label="Categories">{catalog.cats.map((c) => <option key={c.id} value={`category:${c.id}`}>{c.name}</option>)}</optgroup><optgroup label="Products">{catalog.products.map((c) => <option key={c.id} value={`product:${c.id}`}>{c.name}</option>)}</optgroup><optgroup label="Shades">{catalog.variants.map((c) => <option key={c.id} value={`variant:${c.id}`}>{c.label}</option>)}</optgroup></select>
      {targets.map((t, i) => <div key={i} className="inline" style={{ marginTop: 8 }}><span style={{ flex: 1 }}>{nameOf(t)}</span>{p.kind === 'price' && <input type="number" min="0" placeholder="Sale price ₦" value={t.custom_price ?? ''} onChange={(e) => setTargets(targets.map((x, n) => (n === i ? { ...x, custom_price: e.target.value } : x)))} style={{ width: 130 }} aria-label="Promotional price" />}<button className="btn ghost sm" onClick={() => setTargets(targets.filter((_, n) => n !== i))} aria-label="Remove">✕</button></div>)}</Field>}
    <div className="row"><Field label="Starts (Lagos time, optional)"><input type="datetime-local" value={toLagosInput(p.starts_at)} onChange={(e) => setP({ ...p, starts_at: fromLagosInput(e.target.value) })} /></Field><Field label="Ends (Lagos time, optional)"><input type="datetime-local" value={toLagosInput(p.ends_at)} onChange={(e) => setP({ ...p, ends_at: fromLagosInput(e.target.value) })} /></Field></div>
    <Switch checked={p.is_active} onChange={(v) => setP({ ...p, is_active: v })} label="Active" help="Off = never shown. On = runs inside its dates (or immediately if no dates are set)." />
    <Switch checked={p.show_countdown} onChange={(v) => setP({ ...p, show_countdown: v })} label="Show a countdown timer (needs an end date)" />
    <Switch checked={p.banner_enabled} onChange={(v) => setP({ ...p, banner_enabled: v })} label="Show a promotional banner" />
    {p.banner_enabled && <><div className="row"><Field label="Banner title"><input type="text" value={p.banner_title || ''} onChange={(e) => setP({ ...p, banner_title: e.target.value })} /></Field><Field label="Banner text"><input type="text" value={p.banner_text || ''} onChange={(e) => setP({ ...p, banner_text: e.target.value })} /></Field></div><ImageField label="Banner image (optional)" value={p.banner_image_url} onChange={(v) => setP({ ...p, banner_image_url: v })} folder="banners" /></>}
  </Modal>;
}

function Codes() {
  const toast = useToast(), confirm = useConfirm();
  const q = useQuery(async () => must(await db.from('discount_codes').select('*').order('created_at', { ascending: false })), []);
  const [c, setC] = useState(null);
  const save = async () => {
    try {
      if (!c.code.trim()) throw new Error('Enter a code.'); const v = Math.round(Number(c.value)); if (!(v > 0) || (c.kind === 'percent' && v > 100)) throw new Error('Enter a valid value.');
      const { id, created_at, used_count, ...row } = c; row.code = c.code.trim().toUpperCase(); row.value = v; row.min_subtotal = Math.round(Number(c.min_subtotal) || 0); row.usage_limit = c.usage_limit === '' || c.usage_limit == null ? null : Number(c.usage_limit);
      must(id ? await db.from('discount_codes').update(row).eq('id', id) : await db.from('discount_codes').insert(row)); toast('Code saved'); setC(null); q.reload();
    } catch (e) { toast(e.message.includes('uq') ? 'That code already exists.' : e.message, 'err'); }
  };
  return <><div className="inline" style={{ justifyContent: 'space-between' }}><h2>Discount codes</h2><button className="btn rose sm" onClick={() => setC({ code: '', kind: 'percent', value: '', min_subtotal: 0, starts_at: null, expires_at: null, usage_limit: '', allow_with_sales: false, is_active: true, description: '' })}>New code</button></div>
    <Loading q={q} />{q.data && (q.data.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Code</th><th>Discount</th><th>Expires</th><th>Used</th><th>Combine with sales</th><th>Status</th><th /></tr></thead><tbody>{q.data.map((x) => { const expired = x.expires_at && new Date(x.expires_at) <= new Date(); return <tr key={x.id}><td><b>{x.code}</b></td><td>{x.kind === 'percent' ? `${x.value}%` : money(x.value)}{x.min_subtotal > 0 && ` (min ${money(x.min_subtotal)})`}</td><td>{x.expires_at ? fmtDateTime(x.expires_at) : 'Never'}</td><td>{x.used_count}{x.usage_limit != null && ` / ${x.usage_limit}`}</td><td>{x.allow_with_sales ? 'Allowed' : 'No'}</td><td><span className={`pill ${x.is_active && !expired ? 'green' : 'grey'}`}>{expired ? 'Expired' : x.is_active ? 'Active' : 'Off'}</span></td><td className="num"><button className="btn ghost sm" onClick={() => setC(x)}>Edit</button> <button className="btn danger sm" onClick={async () => { if (await confirm({ message: `Delete code ${x.code}?`, confirm: 'Delete' })) { must(await db.from('discount_codes').delete().eq('id', x.id)); q.reload(); } }}>Delete</button></td></tr>; })}</tbody></table></div> : <div className="empty">No discount codes yet.</div>)}
    {c && <Modal title={c.id ? 'Edit code' : 'New discount code'} onClose={() => setC(null)} actions={<><button className="btn ghost" onClick={() => setC(null)}>Cancel</button><button className="btn rose" onClick={save}>Save code</button></>}>
      <div className="row"><Field label="Code"><input type="text" value={c.code} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase() })} /></Field><Field label="Internal note"><input type="text" value={c.description || ''} onChange={(e) => setC({ ...c, description: e.target.value })} /></Field></div>
      <div className="row3"><Field label="Type"><select value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value })}><option value="percent">Percent off</option><option value="fixed">Naira off</option></select></Field><Field label="Value"><input type="number" min="1" value={c.value} onChange={(e) => setC({ ...c, value: e.target.value })} /></Field><Field label="Minimum order (₦)"><input type="number" min="0" value={c.min_subtotal} onChange={(e) => setC({ ...c, min_subtotal: e.target.value })} /></Field></div>
      <div className="row3"><Field label="Starts (Lagos)"><input type="datetime-local" value={toLagosInput(c.starts_at)} onChange={(e) => setC({ ...c, starts_at: fromLagosInput(e.target.value) })} /></Field><Field label="Expires (Lagos)"><input type="datetime-local" value={toLagosInput(c.expires_at)} onChange={(e) => setC({ ...c, expires_at: fromLagosInput(e.target.value) })} /></Field><Field label="Usage limit"><input type="number" min="1" placeholder="Unlimited" value={c.usage_limit ?? ''} onChange={(e) => setC({ ...c, usage_limit: e.target.value })} /></Field></div>
      <Switch checked={c.allow_with_sales} onChange={(v) => setC({ ...c, allow_with_sales: v })} label="Allow this code on top of sale prices" help="Off = the code is rejected when the bag contains any sale-priced item." />
      <Switch checked={c.is_active} onChange={(v) => setC({ ...c, is_active: v })} label="Active" /></Modal>}</>;
}

export default function Promotions() {
  const toast = useToast(), confirm = useConfirm();
  const q = useQuery(async () => ({ promos: must(await db.from('promotions').select('*, targets:promotion_targets(*)').order('created_at', { ascending: false })),
    cats: must(await db.from('categories').select('id,name').order('sort_order')), products: must(await db.from('products').select('id,name').neq('status', 'archived').order('name')),
    variants: (must(await db.from('variants').select('id,name,product:products(name)').not('name', 'is', null))).map((v) => ({ id: v.id, label: `${v.product.name} — ${v.name}` })) }), []);
  const [edit, setEdit] = useState(null);
  const patch = async (p, d, msg) => { try { must(await db.from('promotions').update(d).eq('id', p.id)); toast(msg); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const extend = (p, days) => patch(p, { ends_at: new Date(Math.max(Date.now(), p.ends_at ? new Date(p.ends_at).getTime() : Date.now()) + days * 86400000).toISOString(), is_active: true }, `Extended by ${days} day${days > 1 ? 's' : ''}`);
  return (<>
    <h1>Sales &amp; promotions</h1><p className="muted">Sales never change your regular prices. When a sale ends or is switched off, regular prices, labels, banners, countdowns and the Sale menu link disappear automatically. Times are Lagos time.</p>
    <div className="inline" style={{ justifyContent: 'space-between' }}><h2>Campaigns</h2><button className="btn rose sm" onClick={() => setEdit({})}>New campaign</button></div>
    <Loading q={q} />
    {q.data && (q.data.promos.length ? q.data.promos.map((p) => { const [s, tone] = status(p); return <div className="panel" key={p.id}><div className="inline" style={{ justifyContent: 'space-between' }}><div><b style={{ fontSize: '1.1rem' }}>{p.name}</b> <span className={`pill ${tone}`}>{s}</span><div className="muted small">{describe(p)} · {p.scope === 'all' ? 'All products' : `${p.targets.length} selected item${p.targets.length === 1 ? '' : 's'}`} · {p.starts_at ? fmtDateTime(p.starts_at) : 'no start'} → {p.ends_at ? fmtDateTime(p.ends_at) : 'no end'}</div></div>
      <div className="inline"><button className="btn ghost sm" onClick={() => setEdit(p)}>Edit</button>{s === 'Live' || s === 'Scheduled' ? <button className="btn ghost sm" onClick={() => extend(p, 1)}>+1 day</button> : null}<button className="btn ghost sm" onClick={() => extend(p, 7)}>+7 days</button>
        {s === 'Live' ? <button className="btn danger sm" onClick={async () => { if (await confirm({ message: `End "${p.name}" now? Regular prices return immediately.`, confirm: 'End sale' })) patch(p, { is_active: false, ends_at: new Date().toISOString() }, 'Sale ended'); }}>End now</button> : s === 'Off' ? <button className="btn rose sm" onClick={() => patch(p, { is_active: true }, 'Activated')}>Activate</button> : null}
        <button className="btn danger sm" onClick={async () => { if (await confirm({ message: `Delete "${p.name}"? Past orders keep the prices customers paid.`, confirm: 'Delete' })) { must(await db.from('promotions').delete().eq('id', p.id)); q.reload(); } }}>Delete</button></div></div></div>; }) : <div className="empty">No campaigns yet. Create one when you're ready — nothing is on sale until you activate it.</div>)}
    <Codes />
    {edit && q.data && <Campaign promo={edit} catalog={q.data} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
  </>);
}
