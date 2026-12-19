import { useMemo, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { useSeo } from '../lib/seo';
import { priceFor, productPriceRange } from '../../shared/pricing.js';
import ProductCard from '../components/ProductCard';
import { Empty, Spinner, Countdown } from '../components/bits';
import { money } from '../lib/format';

/** mode: 'all' | 'category' | 'sale' */
export default function Shop({ mode = 'all' }) {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const { loading, products, categories, variantsByProduct, livePromos, reload, hasSale } = useStore();
  const [open, setOpen] = useState(false);
  const cat = mode === 'category' ? categories.find((c) => c.slug === slug) : null;
  const q = (sp.get('q') || '').trim().toLowerCase(), avail = sp.get('avail') || 'all', cats = sp.getAll('cat'), min = sp.get('min'), max = sp.get('max'), sort = sp.get('sort') || 'featured';
  const title = mode === 'sale' ? 'Sale' : cat ? cat.name : 'Shop all';
  useSeo({ title: cat?.seo_title || title, description: cat?.seo_description || cat?.description || `Shop ${title.toLowerCase()} at Tyrem Beauty.` });

  const set = (k, v) => { const n = new URLSearchParams(sp); n.delete(k); (Array.isArray(v) ? v : [v]).filter((x) => x !== '' && x != null && x !== 'all').forEach((x) => n.append(k, x)); setSp(n, { replace: true }); };

  const list = useMemo(() => {
    let rows = products.map((p) => { const vs = (variantsByProduct.get(p.id) || []).filter((v) => v.is_published); return { p, vs, r: productPriceRange(p, vs, livePromos), soldOut: vs.length > 0 && vs.every((v) => v.available <= 0) }; });
    if (mode === 'category' && cat) rows = rows.filter((x) => x.p.category_id === cat.id);
    if (mode === 'sale') rows = rows.filter((x) => x.r.onSale);
    if (mode !== 'category' && cats.length) rows = rows.filter((x) => cats.includes(x.p.category_id));
    if (q) rows = rows.filter((x) => `${x.p.name} ${x.vs.map((v) => v.name).join(' ')}`.toLowerCase().includes(q));
    if (avail === 'in') rows = rows.filter((x) => !x.soldOut && !x.p.is_coming_soon);
    if (avail === 'out') rows = rows.filter((x) => x.soldOut);
    if (min) rows = rows.filter((x) => x.r.max >= Number(min));
    if (max) rows = rows.filter((x) => x.r.min <= Number(max));
    const by = { 'price-asc': (a, b) => a.r.min - b.r.min, 'price-desc': (a, b) => b.r.min - a.r.min, name: (a, b) => a.p.name.localeCompare(b.p.name), featured: (a, b) => a.p.sort_order - b.p.sort_order };
    return rows.sort(by[sort] || by.featured);
  }, [products, variantsByProduct, livePromos, mode, cat, q, avail, cats.join(), min, max, sort]);

  if (loading) return <Spinner />;
  if (mode === 'category' && !cat) return <div className="wrap section"><Empty><h3>Category not found</h3><Link className="btn" to="/shop">Shop all</Link></Empty></div>;
  if (mode === 'sale' && !hasSale) return <div className="wrap section"><Empty><h3>No sale on right now</h3><p>Check back soon.</p><Link className="btn" to="/shop">Shop all</Link></Empty></div>;
  const promo = livePromos.find((p) => p.banner_enabled) || livePromos[0];
  return (
    <>
      <div className="page-head"><div className="wrap"><h1>{title}</h1>
        {cat?.description && <p className="muted" style={{ margin: '8px 0 0' }}>{cat.description}</p>}
        {mode === 'sale' && promo && <p style={{ margin: '8px 0 0' }}>{promo.name}{promo.show_countdown && promo.ends_at && <> · ends in <Countdown to={promo.ends_at} onEnd={reload} /></>}</p>}</div></div>
      <div className="wrap shop-layout">
        <aside className={`filters${open ? ' open' : ''}`} aria-label="Filters">
          <form onSubmit={(e) => e.preventDefault()}>
            <fieldset><legend>Search</legend><input type="search" value={sp.get('q') || ''} onChange={(e) => set('q', e.target.value)} placeholder="Search products" aria-label="Search products" /></fieldset>
            {mode !== 'category' && <fieldset><legend>Category</legend>{categories.map((c) => <label key={c.id}><input type="checkbox" checked={cats.includes(c.id)} onChange={(e) => set('cat', e.target.checked ? [...cats, c.id] : cats.filter((x) => x !== c.id))} />{c.name}</label>)}</fieldset>}
            <fieldset><legend>Price (₦)</legend><div className="row"><input type="number" inputMode="numeric" min="0" placeholder="Min" value={min || ''} onChange={(e) => set('min', e.target.value)} aria-label="Minimum price" /><input type="number" inputMode="numeric" min="0" placeholder="Max" value={max || ''} onChange={(e) => set('max', e.target.value)} aria-label="Maximum price" /></div></fieldset>
            <fieldset><legend>Availability</legend>{[['all', 'All'], ['in', 'In stock'], ['out', 'Sold out']].map(([v, l]) => <label key={v}><input type="radio" name="avail" checked={avail === v} onChange={() => set('avail', v)} />{l}</label>)}</fieldset>
            <button type="button" className="link" onClick={() => setSp({}, { replace: true })}>Clear filters</button>
          </form>
        </aside>
        <div>
          <div className="toolbar"><button className="btn ghost sm filter-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>Filters</button>
            <span className="muted small" role="status">{list.length} product{list.length === 1 ? '' : 's'}</span>
            <label className="small inline">Sort <select value={sort} onChange={(e) => set('sort', e.target.value)} style={{ width: 'auto', minHeight: 38 }}><option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Name</option></select></label></div>
          {list.length ? <div className="grid-products">{list.map(({ p }) => <ProductCard key={p.id} product={p} />)}</div>
            : <Empty><h3>{products.length ? 'No products match your filters' : 'Products are coming soon'}</h3><p>{products.length ? 'Try clearing some filters.' : 'We are getting the shop ready.'}</p></Empty>}
        </div>
      </div>
    </>
  );
}
