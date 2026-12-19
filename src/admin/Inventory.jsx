import { useState } from 'react';
import { db, useQuery, must, Loading, Field, Modal, useToast, fetchAll } from './ui';
import { adminAction } from '../lib/api';
import { fmtDateTime } from '../lib/format';

const KIND = { sale: 'Website sale', manual_sale: 'Manual sale', restock: 'Restock', adjustment: 'Adjustment', cancellation_return: 'Cancellation return', refund_restock: 'Refund restock', initial: 'Initial stock' };

function History({ v, onClose }) {
  const q = useQuery(async () => must(await db.from('stock_movements').select('*').eq('variant_id', v.id).order('created_at', { ascending: false }).limit(100)), [v.id]);
  return <Modal title={`Stock history — ${v.label}`} wide onClose={onClose} actions={<button className="btn ghost" onClick={onClose}>Close</button>}><Loading q={q} />
    {q.data && (q.data.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>Type</th><th className="num">Change</th><th className="num">On hand after</th><th>Note</th><th>By</th></tr></thead><tbody>{q.data.map((m) => <tr key={m.id}><td>{fmtDateTime(m.created_at)}</td><td>{KIND[m.kind]}</td><td className="num"><b style={{ color: m.delta < 0 ? '#a4122f' : '#14532d' }}>{m.delta > 0 ? '+' : ''}{m.delta}</b></td><td className="num">{m.resulting_on_hand}</td><td>{m.reason || ''}</td><td>{m.actor}</td></tr>)}</tbody></table></div> : <div className="empty">No stock movements yet.</div>)}</Modal>;
}

export default function Inventory() {
  const toast = useToast();
  const [m, setM] = useState(null), [hist, setHist] = useState(null), [search, setSearch] = useState(''), [only, setOnly] = useState('all'), [busy, setBusy] = useState(false);
  const q = useQuery(async () => (await fetchAll(() => db.from('variants').select('id,name,stock_on_hand,stock_reserved,available,is_published,is_archived,low_stock_threshold,product:products(name,status,low_stock_threshold)').order('created_at'))).filter((v) => !v.is_archived).map((v) => ({ ...v, label: `${v.product?.name}${v.name ? ' — ' + v.name : ''}`, th: v.low_stock_threshold ?? v.product?.low_stock_threshold ?? 5 })), []);
  const rows = (q.data || []).filter((v) => v.label.toLowerCase().includes(search.toLowerCase()) && (only === 'all' || (only === 'low' && v.available > 0 && v.available <= v.th) || (only === 'out' && v.available <= 0)));
  const submit = async () => {
    setBusy(true);
    try {
      const n = Math.round(Number(m.qty));
      if (m.mode === 'restock') { if (!(n > 0)) throw new Error('Enter how many units were added.'); await adminAction('adjust_stock', { variant_id: m.v.id, delta: n, kind: 'restock', reason: m.reason || 'Restock' }); }
      else { if (!(n >= 0)) throw new Error('Enter the correct count.'); const delta = n - m.v.stock_on_hand; if (delta === 0) throw new Error('That is already the current count.'); await adminAction('adjust_stock', { variant_id: m.v.id, delta, kind: 'adjustment', reason: m.reason }); }
      toast('Stock updated'); setM(null); q.reload();
    } catch (e) { toast(e.message, 'err'); } setBusy(false);
  };
  return (<>
    <h1>Inventory</h1><p className="muted">One shared stock count for website orders and manual sales. "Reserved" is held briefly for customers who are paying.</p>
    <div className="toolbar-adm"><input type="search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" /><select value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Filter"><option value="all">All items</option><option value="low">Low stock</option><option value="out">Sold out</option></select></div>
    <Loading q={q} />
    {q.data && (rows.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Item</th><th className="num">On hand</th><th className="num">Reserved</th><th className="num">Available</th><th className="num">Alert at</th><th>Status</th><th /></tr></thead><tbody>
      {rows.map((v) => <tr key={v.id}><td><b>{v.label}</b>{!v.is_published && <span className="pill grey" style={{ marginLeft: 8 }}>Unpublished</span>}</td><td className="num">{v.stock_on_hand}</td><td className="num">{v.stock_reserved}</td><td className="num"><b>{v.available}</b></td><td className="num">{v.th}</td>
        <td>{v.available <= 0 ? <span className="pill red">Sold out</span> : v.available <= v.th ? <span className="pill amber">Low</span> : <span className="pill green">OK</span>}</td>
        <td className="num" style={{ whiteSpace: 'nowrap' }}><button className="btn rose sm" onClick={() => setM({ v, mode: 'restock', qty: '', reason: '' })}>Restock</button> <button className="btn ghost sm" onClick={() => setM({ v, mode: 'adjust', qty: String(v.stock_on_hand), reason: '' })}>Adjust</button> <button className="btn ghost sm" onClick={() => setHist(v)}>History</button></td></tr>)}</tbody></table></div> : <div className="empty">No items match. Add products first under Products.</div>)}
    {m && <Modal title={`${m.mode === 'restock' ? 'Restock' : 'Adjust stock'} — ${m.v.label}`} onClose={() => setM(null)} actions={<><button className="btn ghost" onClick={() => setM(null)}>Cancel</button><button className="btn rose" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <p className="muted small">Currently {m.v.stock_on_hand} on hand, {m.v.stock_reserved} reserved.</p>
      <Field label={m.mode === 'restock' ? 'Units added' : 'Correct count on hand'}><input type="number" min="0" value={m.qty} onChange={(e) => setM({ ...m, qty: e.target.value })} autoFocus /></Field>
      <Field label={m.mode === 'restock' ? 'Note (optional)' : 'Reason (required)'} help={m.mode === 'adjust' ? 'e.g. damaged, miscount, sample given away' : undefined}><input type="text" value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} /></Field>
      <p className="help">Stock can never go below zero or below units currently reserved.</p></Modal>}
    {hist && <History v={hist} onClose={() => setHist(null)} />}
  </>);
}
