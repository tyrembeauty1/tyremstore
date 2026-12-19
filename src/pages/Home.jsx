import { Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { useSeo } from '../lib/seo';
import ProductCard from '../components/ProductCard';
import { Countdown, Empty, Spinner, SocialIcons } from '../components/bits';

function Row({ title, eyebrow, items, to }) {
  if (!items.length) return null;
  return (
    <section className="section"><div className="wrap">
      <div className="toolbar"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h2 style={{ margin: 0 }}>{title}</h2></div>{to && <Link className="link" to={to}>View all</Link>}</div>
      <div className="grid-products">{items.slice(0, 4).map((p) => <ProductCard key={p.id} product={p} />)}</div>
    </div></section>
  );
}

export default function Home() {
  const { loading, settings, products, categories, livePromos, reload, contact } = useStore();
  const hero = settings.hero || {}, be = settings.brand_expression, hp = settings.homepage || {}, seo = settings.seo || {};
  useSeo({ title: seo.home_title || 'Tyrem Beauty', description: seo.home_description, image: seo.og_image, jsonLd: { '@context': 'https://schema.org', '@type': 'Organization', name: 'Tyrem Beauty', url: location.origin, logo: location.origin + '/logo-black-full.png' } });
  if (loading) return <Spinner />;
  const featured = (hp.featured_product_ids || []).map((id) => products.find((p) => p.id === id)).filter(Boolean);
  const fallbackFeatured = products.filter((p) => p.is_featured);
  const banners = (hp.banners || []).filter((b) => b.enabled !== false && (b.title || b.image_url));
  const campaigns = livePromos.filter((p) => p.banner_enabled);
  return (
    <>
      <section className={`hero${hero.image_url ? '' : ' noimg'}`}>
        <div className="wrap">
          <div>
            {hero.eyebrow && <div className="eyebrow">{hero.eyebrow}</div>}
            <h1>{hero.headline}</h1>
            {be?.visible && be.text && <p className="expr">{be.text}</p>}
            {hero.support && <p className="support">{hero.support}</p>}
            {hero.cta_label && <Link className="btn" to={hero.cta_link || '/shop'}>{hero.cta_label}</Link>}
          </div>
          {hero.image_url && <div className="hero-img"><img src={hero.image_url} alt={hero.image_alt || 'Tyrem Beauty'} fetchPriority="high" /></div>}
        </div>
      </section>

      {campaigns.length > 0 && <section className="section"><div className="wrap banner-row">
        {campaigns.map((c) => (
          <Link key={c.id} to="/sale" className={`banner${c.banner_image_url ? ' img' : ''}`} style={{ textDecoration: 'none' }}>
            {c.banner_image_url && <img className="bg" src={c.banner_image_url} alt="" loading="lazy" />}
            <div className="eyebrow" style={c.banner_image_url ? { color: '#fff' } : undefined}>Sale</div><h3>{c.banner_title || c.name}</h3>{c.banner_text && <p>{c.banner_text}</p>}
            {c.show_countdown && c.ends_at && <Countdown to={c.ends_at} onEnd={reload} />}
          </Link>))}
      </div></section>}

      {hp.show_categories !== false && categories.length > 0 && <section className="section tint"><div className="wrap"><h2 className="center">Shop by category</h2><div className="cat-grid">{categories.map((c) => <Link key={c.id} className="cat" to={`/category/${c.slug}`}>{c.name}</Link>)}</div></div></section>}

      <Row title="Featured" eyebrow="Our picks" items={featured.length ? featured : fallbackFeatured} to="/shop" />
      {hp.show_new !== false && <Row title="New arrivals" items={products.filter((p) => p.is_new)} to="/shop" />}
      {hp.show_best !== false && <Row title="Bestsellers" items={products.filter((p) => p.is_bestseller)} to="/shop" />}
      {products.length === 0 && <section className="section"><div className="wrap"><Empty><h3>Our shop is getting ready</h3><p>Products will appear here soon.</p></Empty></div></section>}

      {banners.length > 0 && <section className="section"><div className="wrap banner-row">{banners.map((b, i) => (
        <Link key={i} to={b.cta_link || '/shop'} className={`banner${b.image_url ? ' img' : ''}`} style={{ textDecoration: 'none' }}>
          {b.image_url && <img className="bg" src={b.image_url} alt="" loading="lazy" />}<h3>{b.title}</h3>{b.text && <p>{b.text}</p>}{b.cta_label && <span className="btn pink sm" style={{ alignSelf: 'flex-start' }}>{b.cta_label}</span>}
        </Link>))}</div></section>}

      <section className="section tint"><div className="wrap center">
        <h2>We're here to help</h2>
        <p className="muted">Questions about an order or a product? Reach us any time.</p>
        {contact.email && <p style={{ fontSize: '1.15rem', margin: '4px 0 14px' }}><a href={`mailto:${contact.email}`}>{contact.email}</a></p>}
        <SocialIcons contact={contact} className="dark center" />
      </div></section>
    </>
  );
}
