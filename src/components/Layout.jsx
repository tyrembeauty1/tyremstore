import { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store';
import { useCart } from '../lib/cart';
import { Countdown, SocialIcons } from './bits';
import { PREVIEW } from '../lib/preview-flag';

function PreviewBanner() {
  const { reload } = useStore();
  const [f, setF] = useState({ sample: false, sale: false, rates: false });
  const [open, setOpen] = useState(false);
  const mod = () => import('../lib/preview.js');
  useEffect(() => { mod().then((m) => setF(m.getFlags())); }, []);
  const flip = (k) => mod().then((m) => { m.setFlag(k, !f[k]); setF(m.getFlags()); reload(); });
  const T = ({ k, label }) => <label className="pv-t"><input type="checkbox" checked={f[k]} onChange={() => flip(k)} /> {label}</label>;
  return <div className="preview-bar" role="note"><b>PROTOTYPE</b> · sample catalogue, placeholder photos, nothing is saved, sent or paid <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide test options' : 'Test options'}</button>
    {open && <div className="pv-opts"><T k="sample" label="Sample stock (labelled test data; real stock starts at zero)" /><T k="sale" label="Sample 20% sale on Lip Oil" /><T k="rates" label="Sample delivery fees for Lagos and Abuja (illustrative, not your real rates)" /></div>}</div>;
}

const I = ({ children }) => <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>;

function PromoStrip() {
  const { livePromos, reload } = useStore();
  const p = livePromos.find((x) => x.banner_enabled && x.banner_text);
  if (!p) return null;
  return <div className="announce promo-strip"><Link to="/sale" style={{ textDecoration: 'none' }}>{p.banner_title ? <b>{p.banner_title} · </b> : null}{p.banner_text}</Link>
    {p.show_countdown && p.ends_at && <> &nbsp;<Countdown to={p.ends_at} onEnd={reload} /></>}</div>;
}

function Header() {
  const { categories, hasSale } = useStore();
  const { count } = useCart();
  const [menu, setMenu] = useState(false), [search, setSearch] = useState(false), [q, setQ] = useState('');
  const nav = useNavigate(), loc = useLocation();
  useEffect(() => { setMenu(false); setSearch(false); }, [loc.pathname]);
  const catLinks = categories.map((c) => [`/category/${c.slug}`, c.name]);
  const links = [['/shop', 'Shop all'], ...catLinks, ...(hasSale ? [['/sale', 'Sale']] : []), ['/about', 'About'], ['/contact', 'Contact']];
  const go = (e) => { e.preventDefault(); nav(`/shop?q=${encodeURIComponent(q)}`); };
  return (
    <header className="header">
      <div className="wrap">
        <button className="icon-btn burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><I><path d="M4 7h16M4 12h16M4 17h16" /></I></button>
        <Link to="/" className="logo" aria-label="Tyrem Beauty home"><img src="/logo-black-wordmark.png" alt="Tyrem Beauty" width="226" height="22" /></Link>
        <nav className="nav" aria-label="Main">{[['/shop', 'Shop all'], ...catLinks.slice(0, 5)].map(([to, l]) => <NavLink key={to} to={to}>{l}</NavLink>)}
          {catLinks.length > 5 && <details className="nav-more"><summary>More</summary><div>{catLinks.slice(5).map(([to, l]) => <NavLink key={to} to={to}>{l}</NavLink>)}</div></details>}
          {[...(hasSale ? [['/sale', 'Sale']] : []), ['/about', 'About'], ['/contact', 'Contact']].map(([to, l]) => <NavLink key={to} to={to} className={to === '/sale' ? 'sale' : ''}>{l}</NavLink>)}</nav>
        <div className="header-actions">
          <button className="icon-btn" aria-label="Search" onClick={() => setSearch(!search)}><I><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I></button>
          <Link to="/bag" className="icon-btn" aria-label={`Shopping bag, ${count} item${count === 1 ? '' : 's'}`}><I><path d="M5 8h14l-1 12H6L5 8z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></I>{count > 0 && <span className="badge">{count}</span>}</Link>
        </div>
      </div>
      {search && <div className="searchbar"><div className="wrap"><form onSubmit={go} role="search"><input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" /><button className="btn" type="submit">Search</button></form></div></div>}
      {menu && <div className="mobile-nav">{links.map(([to, l]) => <Link key={to} to={to}>{l}</Link>)}<Link to="/track">Track your order</Link></div>}
    </header>
  );
}

function Footer() {
  const { settings, contact } = useStore();
  const be = settings.brand_expression;
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="grid">
          <div><img src="/logo-white-wordmark.png" alt="Tyrem Beauty" width="150" height="64" />{be?.visible && be.text && <p className="expr">{be.text}</p>}</div>
          <div><h4>Help</h4><ul><li className="desk"><Link to="/track">Track your order</Link></li><li><Link to="/faqs">FAQs</Link></li><li><Link to="/delivery-and-pickup">Delivery &amp; pickup</Link></li><li><Link to="/returns-and-refunds">Returns &amp; refunds</Link></li></ul></div>
          <div><h4>Contact</h4><ul>
            {contact.email && <li><a href={`mailto:${contact.email}`}>{contact.email}</a></li>}
            <li><SocialIcons contact={contact} /></li></ul></div>
        </div>
        <div className="base"><span>© {new Date().getFullYear()} Tyrem Beauty</span><span><Link to="/privacy-policy">Privacy</Link> · <Link to="/terms-and-conditions">Terms</Link></span></div>
      </div>
    </footer>
  );
}

export default function Layout() {
  const { settings, contact, loading, error } = useStore();
  const a = settings.announcement;
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const hideWa = loc.pathname.startsWith('/checkout') || loc.pathname.startsWith('/bag');   // keep bag and checkout buttons clear
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      {PREVIEW && <PreviewBanner />}
      {a?.enabled && a.text && <div className="announce">{a.link ? <Link to={a.link}>{a.text}</Link> : a.text}</div>}
      <PromoStrip />
      <Header />
      <main id="main">{error ? <div className="wrap section"><div className="alert err">{error}</div></div> : <Outlet />}</main>
      <Footer />
      {contact.whatsapp_link && !hideWa && <a className="wa-float" href={contact.whatsapp_link} target="_blank" rel="noreferrer" aria-label="Chat with us on WhatsApp"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C9 3 3.4 8.6 3.4 15.5c0 2.3.6 4.4 1.7 6.3L3 29l7.4-2c1.8 1 3.9 1.500 6 1.500 6.900 0 12.600-5.600 12.600-12.500S22.900 3 16 3zm0 22.800c-1.900 0-3.800-.5-5.400-1.500l-.4-.2-4.400 1.200 1.200-4.300-.3-.4a10.300 10.300 0 1 1 9.300 5.200zm5.700-7.700c-.3-.2-1.900-.9-2.200-1-.3-.1-.5-.2-.7.200-.2.300-.8 1-1 1.200-.2.200-.4.200-.7.100-.3-.2-1.400-.5-2.600-1.600-1-.9-1.600-1.900-1.800-2.300-.2-.3 0-.5.100-.7l.5-.6c.200-.2.200-.3.300-.5.100-.2.100-.4 0-.6-.1-.2-.7-1.700-1-2.300-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.100-.9.400-.3.300-1.200 1.200-1.200 2.900s1.200 3.400 1.400 3.600c.2.200 2.400 3.700 5.900 5.100.8.400 1.500.6 2 .7.8.3 1.600.2 2.200.1.700-.1 1.900-.8 2.200-1.600.3-.8.300-1.400.2-1.600-.1-.2-.3-.3-.6-.4z" /></svg></a>}
    </>
  );
}
