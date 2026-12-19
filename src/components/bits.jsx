import { useEffect, useState } from 'react';
import { money } from '../lib/format';

export function Price({ info, size }) {
  if (!info) return null;
  return (
    <span className="price" style={size === 'lg' ? { fontSize: '1.4rem' } : undefined}>
      <span className={`now${info.onSale ? ' sale' : ''}`}>{money(info.price)}</span>
      {info.onSale && <><s aria-label={`Original price ${money(info.regular)}`}>{money(info.regular)}</s><span className="off">Save {info.savingsPct}%</span></>}
    </span>
  );
}
export function RangePrice({ r }) {
  const same = r.min === r.max;
  return (
    <span className="price">
      <span className={`now${r.onSale ? ' sale' : ''}`}>{same ? money(r.min) : `${money(r.min)} – ${money(r.max)}`}</span>
      {r.onSale && r.regMin === r.regMax && <s>{money(r.regMin)}</s>}
    </span>
  );
}
export const Spinner = () => <div className="loading" role="status" aria-label="Loading"><span className="spinner" /></div>;
export const Empty = ({ children }) => <div className="empty">{children}</div>;

export function Countdown({ to, onEnd }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const ms = new Date(to).getTime() - now;
  useEffect(() => { if (ms <= 0) onEnd?.(); }, [ms <= 0]);
  if (ms <= 0) return null;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return <span className="countdown" role="timer" aria-label="Time left on sale">{d > 0 && <span><b>{d}</b> d</span>}<span><b>{p(h)}</b> h</span><span><b>{p(m)}</b> m</span><span><b>{p(sec)}</b> s</span></span>;
}

export const Placeholder = ({ label = 'Photo coming soon' }) => (
  <div className="ph-empty" role="img" aria-label={label}><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="1.6" /><path d="m21 15-5-5L5 21" /></svg>{label}</div>
);

export function Img({ img, alt, eager, sizes = '(max-width:700px) 50vw, 25vw' }) {
  if (!img) return <Placeholder />;
  return <img src={img.thumb_url || img.url} srcSet={img.thumb_url ? `${img.thumb_url} 480w, ${img.url} 1600w` : undefined} sizes={sizes} alt={img.alt || alt || ''} loading={eager ? 'eager' : 'lazy'} decoding="async" />;
}

const igUrl = (c) => c.instagram || (c.instagram_handle ? `https://www.instagram.com/${String(c.instagram_handle).replace(/^@/, '')}` : '');
/** Customer support social links: Instagram and WhatsApp as icons only (no text). */
export function SocialIcons({ contact, className = '' }) {
  const ig = igUrl(contact || {}), wa = contact?.whatsapp_link;
  if (!ig && !wa) return null;
  return (
    <div className={`socials ${className}`}>
      {ig && <a href={ig} target="_blank" rel="noreferrer" aria-label={`Instagram ${contact.instagram_handle || ''}`.trim()} title="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r=".6" fill="currentColor" /></svg></a>}
      {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp"><svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16 3C9 3 3.4 8.6 3.4 15.5c0 2.3.6 4.4 1.7 6.3L3 29l7.4-2c1.8 1 3.9 1.5 6 1.5 6.9 0 12.6-5.6 12.6-12.5S22.9 3 16 3zm0 22.8c-1.9 0-3.800-.5-5.400-1.500l-.4-.2-4.400 1.200 1.200-4.300-.3-.4a10.300 10.300 0 1 1 9.300 5.200zm5.700-7.700c-.3-.2-1.900-.9-2.200-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.200-.2.200-.4.200-.7.100-.3-.2-1.400-.5-2.600-1.600-1-.9-1.600-1.900-1.800-2.300-.2-.3 0-.5.100-.7l.5-.6c.2-.2.2-.3.3-.5.1-.2.1-.4 0-.6-.1-.2-.7-1.700-1-2.300-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.200 1.200-1.200 2.900s1.200 3.400 1.400 3.600c.2.200 2.400 3.700 5.900 5.100.8.400 1.500.6 2 .7.8.3 1.600.2 2.200.1.700-.1 1.900-.8 2.200-1.600.3-.8.300-1.400.2-1.600-.1-.2-.3-.3-.6-.4z" /></svg></a>}
    </div>
  );
}
