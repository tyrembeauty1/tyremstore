import { db, siteUrl } from './_lib/util.js';
export const config = { path: '/sitemap.xml' };

export default async () => {
  const sb = db(), base = siteUrl();
  const [{ data: prods }, { data: cats }] = await Promise.all([
    sb.from('products').select('slug,updated_at').eq('status', 'published').eq('is_hidden', false),
    sb.from('categories').select('slug').eq('is_published', true),
  ]);
  const urls = ['/', '/shop', '/about', '/contact', '/faqs', '/delivery-and-pickup', '/returns-and-refunds', '/privacy-policy', '/terms-and-conditions']
    .map((p) => ({ loc: base + p }))
    .concat((cats || []).map((c) => ({ loc: `${base}/category/${c.slug}` })))
    .concat((prods || []).map((p) => ({ loc: `${base}/product/${p.slug}`, lastmod: p.updated_at?.slice(0, 10) })));
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('')}</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } });
};
