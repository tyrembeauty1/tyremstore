import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store';
import { useCart } from '../lib/cart';
import { useSeo } from '../lib/seo';
import { publicDb } from '../lib/supabase';
import { priceFor, productPriceRange } from '../../shared/pricing.js';
import Gallery from '../components/Gallery';
import { Price, RangePrice, Spinner, Empty } from '../components/bits';
import { PREVIEW } from '../lib/preview-flag';
import { useToast } from '../components/Toast';
import { money } from '../lib/format';

export default function Product() {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate(), toast = useToast();
  const { loading, products, variantsByProduct, livePromos, catById } = useStore();
  const { add } = useCart();
  const product = products.find((p) => p.slug === slug);
  const variants = useMemo(() => (product ? (variantsByProduct.get(product.id) || []).filter((v) => v.is_published) : []), [product, variantsByProduct]);
  const [images, setImages] = useState([]);
  const [qty, setQty] = useState(1);
  const wanted = sp.get('shade');
  // Shaded products: the customer must choose a shade themselves (no silent default). Single-item products use their one item.
  const needsShade = Boolean(product?.has_shades);
  const variant = needsShade ? variants.find((v) => v.id === wanted) : (variants.find((v) => v.available > 0) || variants[0]);
  const [shadeErr, setShadeErr] = useState(false);

  useEffect(() => {
    if (!product) return;
    if (PREVIEW) { import('../lib/preview.js').then((m) => setImages(m.previewImages(product.id))); return; }
    publicDb.from('product_images').select('id,product_id,variant_id,url,thumb_url,alt,sort_order,is_primary').eq('product_id', product.id).order('sort_order').then(({ data }) => setImages(data || []));
  }, [product?.id]);
  useEffect(() => { setQty(1); if (variant) setShadeErr(false); }, [variant?.id]);
  useEffect(() => { document.body.classList.add('has-sticky'); return () => document.body.classList.remove('has-sticky'); }, []);

  // each shade has its own gallery; a no-shade product (or a shade with no photos yet) falls back to the product gallery
  const gallery = useMemo(() => {
    const own = variant ? images.filter((i) => i.variant_id === variant.id) : [];
    // no shade chosen yet: show the product's own photos, else one primary photo per shade as an overview
    const overview = () => variants.map((v) => images.find((i) => i.variant_id === v.id && i.is_primary) || images.find((i) => i.variant_id === v.id)).filter(Boolean);
    const rows = own.length ? own : (images.filter((i) => !i.variant_id).length ? images.filter((i) => !i.variant_id) : (variant ? [] : overview()));
    return own.length || variant ? [...rows].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order) : rows;
  }, [images, variant?.id, variants]);

  const info = product && variant ? priceFor(variant, product, livePromos) : null;
  const range = product && !variant && variants.length ? productPriceRange(product, variants, livePromos) : null;
  const label = product ? `${product.name}${product.has_shades && variant?.name ? ` — ${variant.name}` : ''}` : '';
  useSeo({
    title: product?.seo_title || label, description: product?.seo_description || (product?.description || '').slice(0, 155) || undefined, image: gallery[0]?.url,
    jsonLd: product && variants.length ? { '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.description || undefined, image: gallery.map((g) => g.url), brand: { '@type': 'Brand', name: 'Tyrem Beauty' },
      offers: variants.map((v) => ({ '@type': 'Offer', priceCurrency: 'NGN', price: priceFor(v, product, livePromos).price, availability: v.available > 0 && !product.is_coming_soon ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: `${location.origin}/product/${product.slug}?shade=${v.id}`, ...(v.name ? { name: v.name } : {}) })) } : undefined,
  });

  if (loading) return <Spinner />;
  if (!product || variants.length === 0) return <div className="wrap section"><Empty><h3>This product isn't available</h3><Link className="btn" to="/shop">Back to shop</Link></Empty></div>;
  const noShade = needsShade && !variant;
  const sold = variant ? variant.available <= 0 : false, coming = product.is_coming_soon, low = variant ? variant.available > 0 && variant.available <= (product.low_stock_threshold ?? 5) : false;
  const canBuy = Boolean(variant) && !sold && !coming;
  const askShade = () => { setShadeErr(true); document.getElementById('shade-l')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const addToBag = () => { if (noShade) return askShade(); if (!canBuy) return; add(variant.id, qty); toast(`${label} added to your bag`); };
  const buyNow = () => { if (noShade) return askShade(); if (!canBuy) return; add(variant.id, qty); nav('/checkout'); };
  const cat = catById.get(product.category_id);

  return (
    <div className="wrap">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> / <Link to="/shop">Shop</Link>{cat && <> / <Link to={`/category/${cat.slug}`}>{cat.name}</Link></>} / {product.name}</nav>
      <div className="pdp">
        <Gallery key={variant?.id || 'none'} images={gallery} name={label} />
        <div>
          {coming && <div className="eyebrow">Coming soon</div>}
          <h1 style={{ fontSize: 'clamp(2rem,4vw,2.9rem)' }}>{product.name}</h1>
          <div style={{ marginBottom: 14 }}>{info ? <Price info={info} size="lg" /> : range ? <RangePrice r={range} /> : null}</div>
          {product.description && <p className="prose">{product.description}</p>}

          {product.has_shades && variants.length > 0 && <div className="field" role="group" aria-labelledby="shade-l">
            <div className="label f" id="shade-l" style={{ fontWeight: 600, marginBottom: 8 }}>Shade: <span style={{ fontWeight: 400 }}>{variant ? variant.name : 'Please select a shade'}</span></div>
            <div className={`shades${shadeErr ? ' need' : ''}`}>{variants.map((v) => <button key={v.id} type="button" className={`shade${variant && v.id === variant.id ? ' on' : ''}${v.available <= 0 ? ' out' : ''}`} aria-pressed={Boolean(variant) && v.id === variant.id} onClick={() => setSp({ shade: v.id }, { replace: true })}>{v.name}{v.available <= 0 && <small>&nbsp;· sold out</small>}</button>)}</div>
            {shadeErr && !variant && <p className="err" role="alert" style={{ marginTop: 8 }}>Please select a shade before adding to your bag.</p>}
          </div>}

          {noShade ? <p className="stock-note" role="status">Select a shade to see its availability.</p> : <p className={`stock-note ${coming ? 'out' : sold ? 'out' : low ? 'low' : 'in'}`} role="status">{coming ? 'Coming soon' : sold ? 'Sold out' : low ? `Only ${variant.available} left` : 'In stock'}</p>}

          <div className="inline" style={{ margin: '12px 0 18px' }}>
            <div className="qty" role="group" aria-label="Quantity"><button type="button" aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, qty - 1))} disabled={!canBuy}>−</button><span aria-live="polite">{qty}</span><button type="button" aria-label="Increase quantity" onClick={() => setQty(Math.min(qty + 1, variant.available, 20))} disabled={!canBuy}>+</button></div>
          </div>
          <div className="inline">
            {noShade ? <button className="btn rose block" onClick={askShade}>Select a shade</button> : <>
              <button className="btn ghost" style={{ flex: 1 }} onClick={addToBag} disabled={!canBuy}>{canBuy ? 'Add to bag' : coming ? 'Coming soon' : 'Sold out'}</button>
              <button className="btn rose" style={{ flex: 1 }} onClick={buyNow} disabled={!canBuy}>Buy now</button></>}
          </div>

          <div className="acc">
            {product.ingredients && <details><summary>Ingredients</summary><p>{product.ingredients}</p></details>}
            {product.directions && <details><summary>Directions for use</summary><p>{product.directions}</p></details>}
            <details><summary>Delivery &amp; pickup</summary><p>Home delivery, free self pickup, or send your own dispatch rider. <Link className="link" to="/delivery-and-pickup">Read the policy</Link></p></details>
          </div>
        </div>
      </div>
      <div className="sticky-buy">{info ? <Price info={info} /> : range ? <RangePrice r={range} /> : <span />}{noShade ? <button className="btn rose" onClick={askShade}>Select a shade</button> : canBuy && <button className="btn rose" onClick={addToBag}>Add to bag</button>}</div>
    </div>
  );
}
