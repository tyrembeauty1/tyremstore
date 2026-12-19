import { useEffect } from 'react';

const SITE = 'Tyrem Beauty';
function setMeta(attr, name, content) {
  let el = document.head.querySelector(`meta[${attr}="${name}"]`);
  if (!content) { el?.remove(); return; }
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

/** Sets title, description, social preview tags, canonical URL and optional JSON-LD for the current page. */
export function useSeo({ title, description, image, jsonLd, noindex } = {}) {
  useEffect(() => {
    const full = title ? (title.includes(SITE) ? title : `${title} | ${SITE}`) : SITE;
    document.title = full;
    const abs = (u) => (u?.startsWith('http') ? u : u ? location.origin + u : location.origin + '/og-image.jpg');
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', full); setMeta('property', 'og:description', description); setMeta('property', 'og:image', abs(image));
    setMeta('property', 'og:url', location.origin + location.pathname);
    setMeta('name', 'twitter:title', full); setMeta('name', 'twitter:description', description); setMeta('name', 'twitter:image', abs(image));
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : null);
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
    link.href = location.origin + location.pathname;
    let ld = document.getElementById('ld-json');
    if (jsonLd) { if (!ld) { ld = document.createElement('script'); ld.id = 'ld-json'; ld.type = 'application/ld+json'; document.head.appendChild(ld); } ld.textContent = JSON.stringify(jsonLd); } else ld?.remove();
  }, [title, description, image, noindex, JSON.stringify(jsonLd)]);
}
