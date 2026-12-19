import { Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { useSeo } from '../lib/seo';
import { Spinner, SocialIcons } from '../components/bits';

const Page = ({ title, children, desc }) => { useSeo({ title, description: desc }); return <><div className="page-head"><div className="wrap narrow"><h1>{title}</h1></div></div><div className="wrap narrow section">{children}</div></>; };

export function Policy({ k }) {
  const { loading, settings } = useStore();
  const p = settings[k] || {};
  if (loading) return <Spinner />;
  const blocks = String(p.body || '').split(/\n\n+/);
  return <Page title={p.title || 'Policy'}>{blocks.map((b, i) => { const lines = b.split('\n'); return lines.length > 1 && lines[0].length < 60 && !/[.!?]$/.test(lines[0]) ? <div key={i}><h3>{lines[0]}</h3><p className="prose">{lines.slice(1).join('\n')}</p></div> : <p key={i} className="prose">{b}</p>; })}</Page>;
}
export function About() {
  const { loading, settings } = useStore(); const a = settings.about || {};
  if (loading) return <Spinner />;
  return <Page title={a.title || 'About us'}>{a.image_url && <img src={a.image_url} alt={a.title || 'About Tyrem Beauty'} style={{ borderRadius: 16, marginBottom: 24 }} />}{String(a.body || '').split(/\n\n+/).map((b, i) => <p key={i} className="prose">{b}</p>)}</Page>;
}
export function Faqs() {
  const { loading, settings } = useStore(); const f = settings.faqs || [];
  if (loading) return <Spinner />;
  return <Page title="Frequently asked questions">{f.length ? <div className="faq">{f.map((x, i) => <details key={i}><summary>{x.q}</summary><p className="prose">{x.a}</p></details>)}</div> : <p className="muted">No FAQs yet.</p>}<p style={{ marginTop: 24 }}>Still need help? <Link className="link" to="/contact">Contact us</Link>.</p></Page>;
}
export function Contact() {
  const { contact: c } = useStore();
  return <Page title="Contact us" desc="Get in touch with Tyrem Beauty customer support.">
    <p>We're happy to help with orders, products and anything else. Please include your order number if you have one.</p>
    <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 18, alignItems: 'flex-start' }}>
      {c.email && <div><div className="eyebrow">Email</div><a href={`mailto:${c.email}`} style={{ fontSize: '1.2rem' }}>{c.email}</a></div>}
      <SocialIcons contact={c} className="dark" />
    </div></Page>;
}
export const NotFound = () => <Page title="Page not found"><p>We couldn't find that page.</p><Link className="btn" to="/">Go home</Link></Page>;
