// Preview-only catalogue. Loaded only when VITE_PREVIEW=true (see preview-flag.js).
// Names, categories and prices come from the business. Photos are clearly labelled neutral placeholders: no
// invented product photographs, swatches or shade colours. By default every shade has ZERO stock (like the real
// seed). Sample stock for testing the shade picker and bag is an explicit opt-in and never reaches a database.

const CATS = [['Lip Gloss', 'lip-gloss'], ['Lip Oils', 'lip-oils'], ['Lip Care', 'lip-care'], ['Lipliners', 'lipliners'], ['Accessories', 'accessories']];
const PRODUCTS = [
  ['Lip Gloss', 'lip-gloss', 'lip-gloss', 4500, ['Shine', 'Claire', 'Mocha', 'Stardust', 'Petal', 'Flirt', 'Rose', 'Cherie', 'Blush', 'Barbie']],
  ['Lip Oil', 'lip-oil', 'lip-oils', 3500, null],
  ['Lip Butter', 'lip-butter', 'lip-care', 4000, null],
  ['Lip Scrub', 'lip-scrub', 'lip-care', 3500, null],
  ['Transfer Proof Lipliner', 'transfer-proof-lipliner', 'lipliners', 6000, ['Jade', 'Nyx', 'Ruby', 'Noir']],
  ['Silicone Lip Brush', 'silicone-lip-brush', 'accessories', 1000, null],
];
const PHOTOS = 4;
// Flags live in memory so the hosted prototype needs no URL query, storage or page reload.
// VITE_PREVIEW_STOCK=sample starts with sample stock on (used for the hosted prototype); the dev preview starts at zero stock.
const initial = typeof import.meta !== 'undefined' ? import.meta.env : {};
const qs = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const flags = { sample: initial.VITE_PREVIEW_STOCK === 'sample' || qs.get('stock') === 'sample', sale: qs.has('previewsale'), rates: qs.has('rates') };
export const getFlags = () => ({ ...flags });
export const setFlag = (k, v) => { flags[k] = v; cache = null; };
export const sampleStockOn = () => flags.sample;

// ILLUSTRATIVE amounts, off by default, only to show how a configured fee behaves vs. a quotation. NOT real Tyrem Beauty rates.
export const SAMPLE_RATES = [
  { id: 'sample-lagos', state: 'Lagos', city: null, area: null, fee: 1000, is_enabled: true, min_days: null, max_days: null },
  { id: 'sample-abuja', state: 'Federal Capital Territory', city: null, area: null, fee: 2000, is_enabled: true, min_days: null, max_days: null },
];
const id = (kind, n) => `preview-${kind}-${n}`;
const svg = (lines) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="#ECE8E9"/><rect x="40" y="40" width="720" height="920" fill="none" stroke="#B9B1B4" stroke-width="3" stroke-dasharray="14 12"/>` +
  lines.map((t, i) => `<text x="400" y="${400 + i * 58}" text-anchor="middle" font-family="DM Sans,Arial,sans-serif" font-size="${i === 0 ? 30 : 38}" font-weight="${i === 0 ? 700 : 500}" fill="#4A4245">${t.replace(/&/g, '&amp;')}</text>`).join('') + '</svg>');

function build(sample) {
  const categories = CATS.map(([name, slug], i) => ({ id: id('cat', slug), name, slug, sort_order: i + 1, is_published: true, description: null, image_url: null }));
  const catId = Object.fromEntries(categories.map((c) => [c.slug, c.id]));
  const products = [], variants = [];
  PRODUCTS.forEach(([name, slug, cat, price, shades], i) => {
    const pid = id('prod', slug);
    products.push({ id: pid, category_id: catId[cat], name, slug, description: null, ingredients: null, directions: null, regular_price: price, has_shades: Boolean(shades), status: 'published', is_new: i < 2, is_bestseller: i === 0 || i === 4, is_featured: i < 4, is_coming_soon: false, is_hidden: false, low_stock_threshold: 3, weight_grams: null, sort_order: i + 1 });
    (shades || [null]).forEach((sn, j) => {
      let available = 0;
      if (sample) available = sn === 'Barbie' ? 0 : sn === 'Noir' ? 2 : slug === 'silicone-lip-brush' ? 0 : 6;
      variants.push({ id: id('var', `${slug}-${j + 1}`), product_id: pid, name: sn, sku: null, price_override: null, available, is_published: true, sort_order: j + 1 });
    });
  });
  const lipOil = products.find((p) => p.slug === 'lip-oil');
  const promotions = flags.sale ? [{ id: 'preview-promo', name: 'Preview sample sale', kind: 'percent', value: 20, scope: 'selected', is_active: true, starts_at: null, ends_at: null, show_countdown: false, banner_enabled: true, banner_title: 'Preview only', banner_text: 'Sample 20% off Lip Oil. Not a real promotion.', targets: [{ product_id: lipOil.id }] }] : [];
  const copy = { email: 'hello@tyrembeauty.com.ng', whatsapp: '08122866488', whatsapp_link: 'https://wa.me/2348122866488', instagram_handle: '@tyrembeauty_', instagram: 'https://www.instagram.com/tyrembeauty_' };
  const settings = {
    brand_expression: { text: 'A little luxury for your lips.', visible: true },
    hero: { headline: 'Tyrem Beauty', support: 'Lip care and beauty from Nigeria.', cta_label: 'Shop now', cta_link: '/shop', image_url: '' },
    announcement: { enabled: false, text: '', link: '' }, contact: copy, about: { title: 'About Tyrem Beauty', body: 'Tyrem Beauty is a Nigerian lip care and beauty brand.' },
    homepage: { featured_product_ids: [], show_categories: true, show_new: true, show_best: true, banners: [] },
    fulfilment: { home_delivery_enabled: true, pickup_enabled: true, own_rider_enabled: true, pickup_days: [], pickup_hours: { open: '08:00', close: '18:00' }, lagos_days: { min: 1, max: 2 }, other_days: { min: 3, max: 5 }, free_delivery: { enabled: false } },
    store_status: { closed: false, message: '' }, seo: {}, faqs: [],
  };
  const images = [];
  variants.forEach((v) => { const p = products.find((x) => x.id === v.product_id); images.push(photo(p, v, 1)); });
  const rates = flags.rates ? SAMPLE_RATES : [];
  return { settings, categories, products, variants, images, promotions, rates };
}
function photo(p, v, n) {
  const label = v?.name ? `${p.name} · ${v.name}` : p.name;
  const url = svg(['PREVIEW PLACEHOLDER', label, `Photo ${n} of ${PHOTOS}`, 'Real photos are uploaded in Admin']);
  return { id: `preview-img-${v ? v.id : p.id}-${n}`, product_id: p.id, variant_id: v ? v.id : null, url, thumb_url: url, alt: `Placeholder for ${label}, photo ${n}`, sort_order: n, is_primary: n === 1 };
}
let cache; const get = () => (cache ||= build(flags.sample));
export const previewCatalogue = () => get();
/** Every placeholder photo for a product: PHOTOS per shade (or per product when it has no shades). */
export function previewImages(productId) {
  const { products, variants } = get(); const p = products.find((x) => x.id === productId); if (!p) return [];
  const vs = variants.filter((v) => v.product_id === productId);
  return p.has_shades ? vs.flatMap((v) => Array.from({ length: PHOTOS }, (_, i) => photo(p, v, i + 1))) : Array.from({ length: PHOTOS }, (_, i) => photo(p, null, i + 1));
}
