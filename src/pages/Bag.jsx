import { Link } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { useStore } from '../lib/store';
import { useSeo } from '../lib/seo';
import { Img, Price, Empty, Spinner } from '../components/bits';
import { money } from '../lib/format';

export default function Bag() {
  useSeo({ title: 'Shopping bag', noindex: true });
  const { loading, primaryImage } = useStore();
  const { lines, setQty, remove, subtotal, regular, blocked } = useCart();
  if (loading) return <Spinner />;
  if (!lines.length) return <div className="wrap section"><Empty><h2>Your bag is empty</h2><p>Find something you love.</p><Link className="btn" to="/shop">Start shopping</Link></Empty></div>;
  return (
    <div className="wrap"><h1 style={{ paddingTop: 32, fontSize: '2.4rem' }}>Shopping bag</h1>
      <div className="two-col">
        <div>
          {lines.map((l) => {
            const label = l.product.has_shades && l.variant.name ? `${l.product.name} — ${l.variant.name}` : l.product.name;
            return (
              <div className="line" key={l.variant_id}>
                <Link to={`/product/${l.product.slug}?shade=${l.variant_id}`} className="thumb"><Img img={primaryImage(l.product.id, l.variant_id)} alt={label} sizes="84px" /></Link>
                <div>
                  <Link to={`/product/${l.product.slug}?shade=${l.variant_id}`} style={{ fontWeight: 600, textDecoration: 'none' }}>{l.product.name}</Link>
                  {l.variant.name && l.product.has_shades && <div className="muted small">Shade: {l.variant.name}</div>}
                  <div style={{ margin: '6px 0' }}><Price info={l.price} /></div>
                  {(l.soldOut || l.coming) ? <div className="err">{l.coming ? 'Coming soon — remove to continue.' : 'Sold out — remove to continue.'}</div>
                    : l.over && <div className="err">Only {l.available} available — please reduce the quantity.</div>}
                  <div className="inline" style={{ marginTop: 8 }}>
                    <div className="qty" role="group" aria-label={`Quantity for ${label}`}><button aria-label="Decrease" onClick={() => setQty(l.variant_id, l.quantity - 1)}>−</button><span>{l.quantity}</span><button aria-label="Increase" onClick={() => setQty(l.variant_id, l.quantity + 1)} disabled={l.quantity >= l.available}>+</button></div>
                    <button className="link" onClick={() => remove(l.variant_id)}>Remove</button>
                  </div>
                </div>
                <div style={{ fontWeight: 600 }}>{money(l.line_total)}</div>
              </div>);
          })}
        </div>
        <aside className="summary" aria-label="Order summary"><h2 style={{ fontSize: '1.5rem' }}>Summary</h2>
          {regular > subtotal && <div className="r"><span>Original price</span><s>{money(regular)}</s></div>}
          {regular > subtotal && <div className="r" style={{ color: 'var(--rose-text)' }}><span>Sale savings</span><span>−{money(regular - subtotal)}</span></div>}
          <div className="r"><span>Subtotal</span><b>{money(subtotal)}</b></div>
          <p className="muted small">Delivery fees and discount codes are applied at checkout, before you pay.</p>
          {blocked ? <button className="btn block" disabled>Fix items to continue</button> : <Link className="btn rose block" to="/checkout">Checkout</Link>}
          <p className="center small" style={{ marginTop: 12 }}><Link className="link" to="/shop">Continue shopping</Link></p>
        </aside>
      </div>
    </div>
  );
}
