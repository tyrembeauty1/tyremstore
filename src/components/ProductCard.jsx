import { Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { productPriceRange } from '../../shared/pricing.js';
import { RangePrice, Img } from './bits';

export default function ProductCard({ product }) {
  const { variantsByProduct, primaryImage, livePromos, catById } = useStore();
  const vs = (variantsByProduct.get(product.id) || []).filter((v) => v.is_published);
  const range = productPriceRange(product, vs, livePromos);
  const soldOut = vs.length > 0 && vs.every((v) => v.available <= 0);
  const img = primaryImage(product.id, vs[0]?.id);
  const tag = product.is_coming_soon ? ['Coming soon', ''] : soldOut ? ['Sold out', 'sold'] : range.onSale ? [`Sale −${range.savingsPct}%`, 'sale'] : product.is_new ? ['New', ''] : product.is_bestseller ? ['Bestseller', ''] : null;
  return (
    <Link to={`/product/${product.slug}`} className="card">
      <div className="ph"><Img img={img} alt={product.name} />{tag && <span className={`tag ${tag[1]}`}>{tag[0]}</span>}</div>
      <h3>{product.name}</h3>
      <div className="sub">{product.has_shades && vs.length > 1 ? `${vs.length} shades · ` : ''}{catById.get(product.category_id)?.name}</div>
      <RangePrice r={range} />
    </Link>
  );
}
