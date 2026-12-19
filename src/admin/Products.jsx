import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db, useQuery, must, Loading, Field, Switch, Modal, useConfirm, useToast, uploadImage, removeStored } from './ui';
import { money, slugify } from '../lib/format';

/* ───────── Categories ───────── */
function Categories({ onClose, onChange }) {
  const toast = useToast(), confirm = useConfirm();
  const q = useQuery(async () => must(await db.from('categories').select('*').order('sort_order')), []);
  const [edit, setEdit] = useState(null);
  const save = async () => {
    try {
      const c = { ...edit, slug: slugify(edit.slug || edit.name) }; if (!c.name?.trim()) throw new Error('Enter a name.');
      c.sort_order = Number(c.sort_order) || 0;
      must(c.id ? await db.from('categories').update(c).eq('id', c.id) : await db.from('categories').insert(c));
      toast('Category saved'); setEdit(null); q.reload(); onChange();
    } catch (e) { toast(e.message.includes('duplicate') ? 'That slug is already used.' : e.message, 'err'); }
  };
  const del = async (c) => { if (!(await confirm({ message: `Delete the category "${c.name}"? Its products are kept but become uncategorised.`, confirm: 'Delete' }))) return; try { must(await db.from('categories').delete().eq('id', c.id)); q.reload(); onChange(); } catch (e) { toast(e.message, 'err'); } };
  return <Modal title="Categories" onClose={onClose} wide actions={<button className="btn ghost" onClick={onClose}>Close</button>}>
    <Loading q={q} />
    {q.data && !edit && <><div className="tbl-wrap"><table className="tbl"><thead><tr><th>Name</th><th>Order</th><th>Shown</th><th /></tr></thead><tbody>{q.data.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.sort_order}</td><td>{c.is_published ? 'Yes' : 'Hidden'}</td><td className="num"><button className="btn ghost sm" onClick={() => setEdit(c)}>Edit</button> <button className="btn danger sm" onClick={() => del(c)}>Delete</button></td></tr>)}</tbody></table></div>
      <p><button className="btn rose sm" onClick={() => setEdit({ name: '', slug: '', description: '', sort_order: (q.data.length + 1), is_published: true })}>Add category</button></p></>}
    {edit && <div><Field label="Name"><input type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
      <Field label="URL slug" help="Used in the page address. Leave blank to generate from the name."><input type="text" value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></Field>
      <Field label="Description (optional)"><textarea value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
      <div className="row"><Field label="Display order"><input type="number" value={edit.sort_order} onChange={(e) => setEdit({ ...edit, sort_order: e.target.value })} /></Field><Field label="Page title (SEO)"><input type="text" value={edit.seo_title || ''} onChange={(e) => setEdit({ ...edit, seo_title: e.target.value })} /></Field></div>
      <Field label="Meta description (SEO)"><textarea value={edit.seo_description || ''} onChange={(e) => setEdit({ ...edit, seo_description: e.target.value })} style={{ minHeight: 60 }} /></Field>
      <Switch checked={edit.is_published} onChange={(v) => setEdit({ ...edit, is_published: v })} label="Show this category on the website" />
      <div className="inline"><button className="btn rose" onClick={save}>Save</button><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div></div>}
  </Modal>;
}

/* ───────── Product list ───────── */
export default function Products() {
  const nav = useNavigate(), toast = useToast();
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState(''), [cats, setCats] = useState(false), [creating, setCreating] = useState(null);
  const q = useQuery(async () => ({
    products: must(await db.from('products').select('*, category:categories(name), variants(id,is_published,stock_on_hand,stock_reserved)').order('sort_order')),
    categories: must(await db.from('categories').select('id,name').order('sort_order')) }), []);
  const create = async () => {
    try {
      const n = creating; if (!n.name.trim()) throw new Error('Enter a product name.'); const price = Math.round(Number(n.price)); if (!(price >= 0)) throw new Error('Enter a regular price.');
      let categoryId = n.category_id;
      if (categoryId === '__new') {
        const cn = (n.new_category || '').trim(); if (!cn) throw new Error('Enter a name for the new category.');
        let cslug = slugify(cn); const { data: cx } = await db.from('categories').select('slug').like('slug', `${cslug}%`); if (cx?.some((x) => x.slug === cslug)) cslug += '-' + Math.random().toString(36).slice(2, 6);
        categoryId = must(await db.from('categories').insert({ name: cn, slug: cslug, sort_order: (q.data?.categories.length || 0) + 1, is_published: true }).select('id').single()).id;
      }
      let slug = slugify(n.name); const { data: ex } = await db.from('products').select('slug').like('slug', `${slug}%`); if (ex?.some((x) => x.slug === slug)) slug += '-' + Math.random().toString(36).slice(2, 6);
      const p = must(await db.from('products').insert({ name: n.name.trim(), slug, category_id: categoryId || null, regular_price: price, has_shades: n.has_shades, status: 'draft' }).select('id').single());
      if (!n.has_shades) must(await db.from('variants').insert({ product_id: p.id, name: null, is_published: false }));
      nav(`/admin/products/${p.id}`);
    } catch (e) { toast(e.message, 'err'); }
  };
  const rows = (q.data?.products || []).filter((p) => (filter === 'all' || p.status === filter) && p.name.toLowerCase().includes(search.toLowerCase()));
  return (<>
    <h1>Products</h1><p className="muted">Products stay unpublished until you publish them. Shades and stock are managed inside each product.</p>
    <div className="toolbar-adm"><button className="btn rose" onClick={() => setCreating({ name: '', price: '', category_id: '', has_shades: false })}>Add product</button><button className="btn ghost" onClick={() => setCats(true)}>Manage categories</button>
      <input type="search" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" /><select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Status"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="archived">Archived</option></select></div>
    <Loading q={q} />
    {q.data && (rows.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Product</th><th>Category</th><th className="num">Price</th><th>Shades / items</th><th className="num">In stock</th><th>Status</th></tr></thead><tbody>
      {rows.map((p) => { const pub = p.variants.filter((v) => v.is_published).length; return <tr key={p.id} className="click" onClick={() => nav(`/admin/products/${p.id}`)}><td><b>{p.name}</b>{p.is_hidden && <span className="pill grey" style={{ marginLeft: 8 }}>Hidden</span>}{p.is_coming_soon && <span className="pill amber" style={{ marginLeft: 8 }}>Coming soon</span>}</td><td>{p.category?.name || '—'}</td><td className="num">{money(p.regular_price)}</td><td>{p.has_shades ? `${pub} of ${p.variants.length} published` : pub ? 'Published' : 'Not published'}</td><td className="num">{p.variants.reduce((a, v) => a + v.stock_on_hand, 0)}</td>
        <td><span className={`pill ${p.status === 'published' ? 'green' : p.status === 'archived' ? 'grey' : 'amber'}`}>{p.status}</span></td></tr>; })}</tbody></table></div> : <div className="empty">No products found.</div>)}
    {cats && <Categories onClose={() => setCats(false)} onChange={q.reload} />}
    {creating && <Modal title="Add product" onClose={() => setCreating(null)} actions={<><button className="btn ghost" onClick={() => setCreating(null)}>Cancel</button><button className="btn rose" onClick={create}>Create product</button></>}>
      <Field label="Product name"><input type="text" value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} autoFocus /></Field>
      <div className="row"><Field label="Category"><select value={creating.category_id} onChange={(e) => setCreating({ ...creating, category_id: e.target.value })}><option value="">None</option>{q.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="__new">+ New category…</option></select></Field>
        <Field label="Regular price (₦)"><input type="number" min="0" value={creating.price} onChange={(e) => setCreating({ ...creating, price: e.target.value })} /></Field></div>
      {creating.category_id === '__new' && <Field label="New category name" help="It appears in the shop menu as soon as it has a published product."><input type="text" value={creating.new_category || ''} onChange={(e) => setCreating({ ...creating, new_category: e.target.value })} /></Field>}
      <Switch checked={creating.has_shades} onChange={(v) => setCreating({ ...creating, has_shades: v })} label="This product comes in shades" help="Each shade gets its own gallery, stock and optional price." /></Modal>}
  </>);
}

/* ───────── Gallery manager (one gallery per shade, or the product itself) ───────── */
function GalleryManager({ productId, variantId, name }) {
  const toast = useToast(), confirm = useConfirm(), pick = useRef(), replaceRef = useRef(), [busy, setBusy] = useState(false), [target, setTarget] = useState(null);
  const q = useQuery(async () => { let r = db.from('product_images').select('*').eq('product_id', productId).order('sort_order'); r = variantId ? r.eq('variant_id', variantId) : r.is('variant_id', null); return must(await r); }, [productId, variantId]);
  const imgs = q.data || [];
  const upload = async (files) => {
    setBusy(true);
    try {
      let order = imgs.reduce((m, i) => Math.max(m, i.sort_order), -1) + 1, first = imgs.length === 0;
      for (const f of files) {
        const r = await uploadImage(f, `products/${productId}`);
        must(await db.from('product_images').insert({ product_id: productId, variant_id: variantId || null, ...r, sort_order: order++, is_primary: first, alt: '' })); first = false;
      }
      toast(`${files.length} photo${files.length > 1 ? 's' : ''} uploaded`); q.reload();
    } catch (e) { toast(e.message, 'err'); } setBusy(false);
  };
  const move = async (i, d) => { const a = imgs[i], b = imgs[i + d]; if (!b) return; try { must(await db.from('product_images').update({ sort_order: b.sort_order }).eq('id', a.id)); must(await db.from('product_images').update({ sort_order: a.sort_order }).eq('id', b.id)); if (a.sort_order === b.sort_order) must(await db.from('product_images').update({ sort_order: a.sort_order + d }).eq('id', a.id)); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const primary = async (im) => { try { for (const o of imgs.filter((x) => x.is_primary && x.id !== im.id)) must(await db.from('product_images').update({ is_primary: false }).eq('id', o.id)); must(await db.from('product_images').update({ is_primary: true }).eq('id', im.id)); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const del = async (im) => {
    if (!(await confirm({ message: 'Delete this photo permanently?', confirm: 'Delete' }))) return;
    try { must(await db.from('product_images').delete().eq('id', im.id)); await removeStored(im.storage_path); const rest = imgs.filter((x) => x.id !== im.id); if (im.is_primary && rest[0]) must(await db.from('product_images').update({ is_primary: true }).eq('id', rest[0].id)); q.reload(); } catch (e) { toast(e.message, 'err'); }
  };
  const replace = async (file) => { if (!file || !target) return; setBusy(true); try { const r = await uploadImage(file, `products/${productId}`); must(await db.from('product_images').update(r).eq('id', target.id)); await removeStored(target.storage_path); toast('Photo replaced'); q.reload(); } catch (e) { toast(e.message, 'err'); } setBusy(false); setTarget(null); };
  const alt = async (im, v) => { if (v === (im.alt || '')) return; try { must(await db.from('product_images').update({ alt: v }).eq('id', im.id)); toast('Description saved'); } catch (e) { toast(e.message, 'err'); } };
  return <div><div className="inline" style={{ justifyContent: 'space-between', marginBottom: 8 }}><b>Photos {name && `— ${name}`} <span className="muted small">({imgs.length})</span></b>
    <span><input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} /><button className="btn ghost sm" disabled={busy} onClick={() => pick.current.click()}>{busy ? 'Working…' : 'Upload photos'}</button></span></div>
    <input ref={replaceRef} type="file" accept="image/*" hidden onChange={(e) => { replace(e.target.files[0]); e.target.value = ''; }} />
    {imgs.length === 0 ? <div className="empty small">No photos yet. Upload product, swatch, texture or lifestyle photos — there is no limit. The storefront shows a neutral placeholder until you do.</div>
      : <div className="img-grid">{imgs.map((im, i) => <div key={im.id} className={`img-tile${im.is_primary ? ' primary' : ''}`}><img src={im.thumb_url || im.url} alt={im.alt || ''} />{im.is_primary && <span className="pbadge">Primary</span>}
        <input type="text" defaultValue={im.alt || ''} placeholder="Describe photo" aria-label="Alt text" onBlur={(e) => alt(im, e.target.value)} style={{ minHeight: 32, fontSize: 12, padding: '4px 8px', border: 0, borderTop: '1px solid var(--line)', borderRadius: 0 }} />
        <div className="tools"><button title="Move earlier" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)}>◀</button><button title="Move later" aria-label="Move later" disabled={i === imgs.length - 1} onClick={() => move(i, 1)}>▶</button><button title="Set as primary" aria-label="Set as primary" disabled={im.is_primary} onClick={() => primary(im)}>★</button><button title="Replace" aria-label="Replace photo" onClick={() => { setTarget(im); replaceRef.current.click(); }}>⟳</button><button title="Delete" aria-label="Delete photo" onClick={() => del(im)}>✕</button></div></div>)}</div>}
  </div>;
}

/* ───────── Product editor ───────── */
export function ProductEditor() {
  const { id } = useParams(), nav = useNavigate(), toast = useToast(), confirm = useConfirm();
  const q = useQuery(async () => ({
    product: must(await db.from('products').select('*').eq('id', id).single()),
    variants: must(await db.from('variants').select('*').eq('product_id', id).order('sort_order')),
    categories: must(await db.from('categories').select('id,name').order('sort_order')) }), [id]);
  const [p, setP] = useState(null), [saving, setSaving] = useState(false), [openShade, setOpenShade] = useState(null);
  useEffect(() => { if (q.data) setP(q.data.product); }, [q.data?.product]);
  if (!p) return <Loading q={q} />;
  const variants = q.data.variants, set = (k) => (v) => setP({ ...p, [k]: v }), inp = (k) => (e) => setP({ ...p, [k]: e.target.value });
  const save = async () => {
    setSaving(true);
    try {
      const price = Math.round(Number(p.regular_price)); if (!(price >= 0)) throw new Error('Enter a valid regular price.'); if (!p.name.trim()) throw new Error('Enter a name.');
      if (p.status === 'published' && !variants.some((v) => v.is_published && !v.is_archived)) throw new Error('Publish at least one shade/item before publishing the product, or keep it as a draft.');
      if (p.has_shades && variants.some((v) => !v.name?.trim())) throw new Error('Every shade needs a name.');
      const { id: _i, created_at, updated_at, ...rest } = p;
      must(await db.from('products').update({ ...rest, regular_price: price, slug: slugify(p.slug || p.name), weight_grams: p.weight_grams === '' || p.weight_grams == null ? null : Number(p.weight_grams), low_stock_threshold: Number(p.low_stock_threshold) || 0, category_id: p.category_id || null }).eq('id', id));
      toast('Product saved'); q.reload();
    } catch (e) { toast(e.message.includes('products_slug_key') ? 'That URL slug is already used.' : e.message, 'err'); } setSaving(false);
  };
  const archive = async () => { if (!(await confirm({ message: 'Archive this product? It disappears from the store; sales history is kept.', confirm: 'Archive' }))) return; must(await db.from('products').update({ status: 'archived' }).eq('id', id)); toast('Archived'); q.reload(); };
  const del = async () => { if (!(await confirm({ message: `Permanently delete "${p.name}", its shades and photos? Past orders keep their line items. Archiving is usually better.`, confirm: 'Delete permanently' }))) return;
    try { const { data: imgs } = await db.from('product_images').select('storage_path').eq('product_id', id); for (const i of imgs || []) await removeStored(i.storage_path); must(await db.from('products').delete().eq('id', id)); nav('/admin/products'); } catch (e) { toast(e.message, 'err'); } };

  const addShade = async () => { try { must(await db.from('variants').insert({ product_id: id, name: '', is_published: false, sort_order: variants.length + 1 })); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const saveVariant = async (v) => { try { if (p.has_shades && !v.name?.trim()) throw new Error('Give the shade a name.'); must(await db.from('variants').update({ name: v.name?.trim() || null, sku: v.sku || null, price_override: v.price_override === '' || v.price_override == null ? null : Math.round(Number(v.price_override)), low_stock_threshold: v.low_stock_threshold === '' || v.low_stock_threshold == null ? null : Number(v.low_stock_threshold), is_published: v.is_published, sort_order: Number(v.sort_order) || 0 }).eq('id', v.id)); toast('Saved'); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const delVariant = async (v) => { if (!(await confirm({ message: `Remove ${v.name || 'this item'}? Its photos are deleted. Past orders keep their records.`, confirm: 'Remove' }))) return; try { const { data: imgs } = await db.from('product_images').select('storage_path').eq('variant_id', v.id); for (const i of imgs || []) await removeStored(i.storage_path); must(await db.from('variants').delete().eq('id', v.id)); q.reload(); } catch (e) { toast(e.message.includes('reserved') ? 'This shade has stock reserved by an open checkout.' : e.message, 'err'); } };

  const archiveVariant = async (v) => { if (!(await confirm({ message: `Archive ${v.name || 'this item'}? It is hidden from the store and cannot be bought. Photos, stock and sales history are kept, and you can restore it later.`, confirm: 'Archive shade' }))) return;
    try { must(await db.from('variants').update({ is_archived: true, is_published: false }).eq('id', v.id)); toast('Shade archived'); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const restoreVariant = async (v) => { try { must(await db.from('variants').update({ is_archived: false, is_published: false }).eq('id', v.id)); toast('Shade restored as unpublished. Open it and switch on Published when it is back in stock.'); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const liveShades = variants.filter((v) => !v.is_archived), archivedShades = variants.filter((v) => v.is_archived);

  return (<>
    <p><Link to="/admin/products" className="link">← All products</Link></p>
    <div className="inline" style={{ justifyContent: 'space-between' }}><h1>{p.name}</h1><div className="inline"><button className="btn rose" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save product'}</button></div></div>
    <div className="panel"><h2>Details</h2>
      <div className="row"><Field label="Name"><input type="text" value={p.name} onChange={inp('name')} /></Field><Field label="URL slug"><input type="text" value={p.slug} onChange={inp('slug')} /></Field></div>
      <div className="row3"><Field label="Category"><select value={p.category_id || ''} onChange={inp('category_id')}><option value="">None</option>{q.data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Regular price (₦)" help="Sales never overwrite this."><input type="number" min="0" value={p.regular_price} onChange={inp('regular_price')} /></Field>
        <Field label="Status"><select value={p.status} onChange={inp('status')}><option value="draft">Draft (not on website)</option><option value="published">Published</option><option value="archived">Archived</option></select></Field></div>
      <Field label="Description"><textarea value={p.description || ''} onChange={inp('description')} placeholder="Only add what you know to be true about this product." /></Field>
      <div className="row"><Field label="Ingredients"><textarea value={p.ingredients || ''} onChange={inp('ingredients')} /></Field><Field label="Directions for use"><textarea value={p.directions || ''} onChange={inp('directions')} /></Field></div>
      <div className="row3"><Field label="Low stock alert at (units)"><input type="number" min="0" value={p.low_stock_threshold} onChange={inp('low_stock_threshold')} /></Field><Field label="Weight per unit (grams)" help="Only needed for weight-based delivery rates."><input type="number" min="0" value={p.weight_grams ?? ''} onChange={inp('weight_grams')} /></Field><Field label="Sort order"><input type="number" value={p.sort_order} onChange={inp('sort_order')} /></Field></div>
      <div className="row"><div><Switch checked={p.is_new} onChange={set('is_new')} label="New arrival" /><Switch checked={p.is_bestseller} onChange={set('is_bestseller')} label="Bestseller" /><Switch checked={p.is_featured} onChange={set('is_featured')} label="Featured on homepage" /></div>
        <div><Switch checked={p.is_coming_soon} onChange={set('is_coming_soon')} label="Coming soon" help="Visible but cannot be purchased." /><Switch checked={p.is_hidden} onChange={set('is_hidden')} label="Temporarily hide from the website" /><Switch checked={p.has_shades} onChange={set('has_shades')} label="Comes in shades" /></div></div>
      <details><summary className="small" style={{ cursor: 'pointer' }}>Search engine (SEO)</summary><Field label="Page title"><input type="text" value={p.seo_title || ''} onChange={inp('seo_title')} /></Field><Field label="Meta description"><textarea value={p.seo_description || ''} onChange={inp('seo_description')} style={{ minHeight: 60 }} /></Field></details>
    </div>

    {p.has_shades ? <div className="panel"><div className="inline" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Shades</h2><button className="btn ghost sm" onClick={addShade}>Add shade</button></div>
      <p className="muted small">Each shade has its own photos, stock, regular price and promotional price. Unpublished or archived shades are not shown to customers. Set each shade's stock quantity under <Link className="link" to="/admin/inventory">Inventory</Link>.</p>
      {liveShades.length === 0 && <div className="empty">No shades yet.</div>}
      {liveShades.map((v) => <ShadeCard key={v.id} v={v} product={p} onSave={saveVariant} onDelete={delVariant} onArchive={archiveVariant} open={openShade === v.id} onToggle={() => setOpenShade(openShade === v.id ? null : v.id)} />)}
      {archivedShades.length > 0 && <details style={{ marginTop: 18 }}><summary style={{ cursor: 'pointer', fontWeight: 600 }}>Archived shades ({archivedShades.length})</summary>
        <p className="muted small">Hidden from the store. Restore a shade to bring it back (it returns unpublished, so you can check its stock and photos first).</p>
        {archivedShades.map((v) => <div className="shade-card" key={v.id}><div className="inline" style={{ justifyContent: 'space-between' }}><b>{v.name}</b><span><span className="pill grey">Archived</span> <span className="muted small">stock {v.stock_on_hand}</span> <button className="btn ghost sm" onClick={() => restoreVariant(v)}>Restore shade</button></span></div></div>)}</details>}</div>
      : <div className="panel"><h2>Availability &amp; photos</h2>{variants[0] ? <><Switch checked={variants[0].is_published} onChange={async (val) => { await saveVariant({ ...variants[0], is_published: val }); }} label="Available for sale" help="Stock is managed under Inventory." /><p className="small">Stock on hand: <b>{variants[0].stock_on_hand}</b> · <Link className="link" to="/admin/inventory">Adjust in inventory</Link></p><GalleryManager productId={id} variantId={null} /></> : <div className="alert warn">This product has no sellable item. <button className="link" onClick={addShade}>Add one</button></div>}</div>}

    <div className="panel"><h2>Danger zone</h2><div className="inline"><button className="btn ghost" onClick={archive} disabled={p.status === 'archived'}>Archive product</button><button className="btn danger" onClick={del}>Delete permanently</button></div></div>
  </>);
}

function ShadeCard({ v, product, onSave, onDelete, onArchive, open, onToggle }) {
  const [d, setD] = useState(v); useEffect(() => setD(v), [v]);
  return <div className="shade-card"><div className="inline" style={{ justifyContent: 'space-between' }}><b>{v.name || <span className="err">Unnamed shade</span>}</b><span><span className={`pill ${v.is_published ? 'green' : 'amber'}`}>{v.is_published ? 'Published' : 'Unpublished'}</span> <span className="muted small">stock {v.stock_on_hand}{v.stock_reserved > 0 ? ` (${v.stock_reserved} reserved)` : ''}</span> <button className="btn ghost sm" onClick={onToggle}>{open ? 'Close' : 'Edit'}</button></span></div>
    {open && <div style={{ marginTop: 14 }}>
      <div className="row3"><Field label="Shade name"><input type="text" value={d.name || ''} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Regular price for this shade (₦)" help={`Leave blank to use the product price (${money(product.regular_price)}).`}><input type="number" min="0" value={d.price_override ?? ''} onChange={(e) => setD({ ...d, price_override: e.target.value })} /></Field>
        <Field label="Low stock alert (units)" help="Blank = product default"><input type="number" min="0" value={d.low_stock_threshold ?? ''} onChange={(e) => setD({ ...d, low_stock_threshold: e.target.value })} /></Field></div>
      <div className="row"><Field label="SKU (optional)"><input type="text" value={d.sku || ''} onChange={(e) => setD({ ...d, sku: e.target.value })} /></Field><Field label="Order"><input type="number" value={d.sort_order} onChange={(e) => setD({ ...d, sort_order: e.target.value })} /></Field></div>
      <Switch checked={d.is_published} onChange={(val) => setD({ ...d, is_published: val })} label="Published (visible and purchasable)" />
      <div className="inline" style={{ marginBottom: 16 }}><button className="btn rose sm" onClick={() => onSave(d)}>Save shade</button><button className="btn ghost sm" onClick={() => onArchive(v)}>Archive shade</button><button className="btn danger sm" onClick={() => onDelete(v)}>Delete shade</button></div>
      <ShadePromo v={v} product={product} />
      <GalleryManager productId={product.id} variantId={v.id} name={v.name} /></div>}</div>;
}

/* Quick promotional price for ONE shade. Stored as a normal promotion (kind "price") targeting that shade, so it follows the same
   rules as every other sale: the regular price is never overwritten, and previous orders keep what customers paid.
   For dated campaigns, percentages, banners and countdowns use Sales & Promotions. */
function ShadePromo({ v, product }) {
  const toast = useToast();
  const q = useQuery(async () => must(await db.from('promotion_targets').select('id,custom_price,promotion:promotions(id,name,kind,is_active)').eq('variant_id', v.id)), [v.id]);
  const mine = (q.data || []).find((t) => t.promotion?.kind === 'price' && t.promotion?.name?.startsWith('Shade price:'));
  const [price, setPrice] = useState('');
  useEffect(() => { setPrice(mine ? String(mine.custom_price ?? '') : ''); }, [mine?.id, mine?.custom_price]);
  const regular = v.price_override ?? product.regular_price;
  const save = async (active = true) => {
    try {
      const n = Math.round(Number(price));
      if (price === '' || !(n >= 0)) throw new Error('Enter the promotional price in naira.');
      if (n >= regular) throw new Error(`The promotional price must be lower than the regular price (${money(regular)}).`);
      if (mine) { must(await db.from('promotion_targets').update({ custom_price: n }).eq('id', mine.id)); must(await db.from('promotions').update({ is_active: active }).eq('id', mine.promotion.id)); }
      else {
        const pr = must(await db.from('promotions').insert({ name: `Shade price: ${product.name} — ${v.name}`, kind: 'price', value: 0, scope: 'selected', is_active: active }).select('id').single());
        must(await db.from('promotion_targets').insert({ promotion_id: pr.id, variant_id: v.id, custom_price: n }));
      }
      toast(active ? 'Promotional price is live' : 'Promotional price saved (off)'); q.reload();
    } catch (e) { toast(e.message, 'err'); }
  };
  const turnOff = async () => { try { must(await db.from('promotions').update({ is_active: false }).eq('id', mine.promotion.id)); toast('Promotional price switched off; the regular price applies again'); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  const remove = async () => { try { must(await db.from('promotions').delete().eq('id', mine.promotion.id)); toast('Promotional price removed'); q.reload(); } catch (e) { toast(e.message, 'err'); } };
  return <div style={{ margin: '4px 0 18px', padding: 14, border: '1px solid var(--line)', borderRadius: 12 }}>
    <b>Promotional price</b> {mine?.promotion?.is_active ? <span className="pill green">Live</span> : mine ? <span className="pill grey">Off</span> : null}
    <p className="muted small" style={{ margin: '4px 0 10px' }}>Regular price: {money(regular)}. Customers see the regular price struck through next to this price while it is live. It never overwrites the regular price. For dates, percentages, banners or countdowns use <Link className="link" to="/admin/promotions">Sales &amp; Promotions</Link>.</p>
    <div className="inline"><input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="₦" style={{ maxWidth: 160 }} aria-label={`Promotional price for ${v.name}`} />
      <button className="btn rose sm" onClick={() => save(true)}>{mine?.promotion?.is_active ? 'Update' : 'Switch on'}</button>
      {mine?.promotion?.is_active && <button className="btn ghost sm" onClick={turnOff}>Switch off</button>}
      {mine && <button className="btn ghost sm" onClick={remove}>Remove</button>}</div>
  </div>;
}
