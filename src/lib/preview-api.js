// Stand-in for the server in the hosted prototype / dev preview. It prices the bag with the SAME shared rules the real server
// uses (sale prices, delivery resolution), but it never creates an order, takes a payment or changes stock.
import { priceCart } from '../../shared/pricing.js';
import { resolveDelivery } from '../../shared/delivery.js';

const err = (message, extra = {}) => Object.assign(new Error(message), { data: extra, status: 400 });

export async function previewApi(path, body) {
  const m = await import('./preview.js');
  const cat = m.previewCatalogue();
  if (path === '/api/price-cart') {
    const lines = [];
    for (const it of body.items || []) {
      const v = cat.variants.find((x) => x.id === it.variant_id), p = v && cat.products.find((x) => x.id === v.product_id);
      if (!v || !p) throw err('An item in your bag is no longer available.');
      if (v.available < it.quantity) throw err(v.available ? `Only ${v.available} of ${p.name}${v.name ? ' — ' + v.name : ''} left.` : `${p.name}${v.name ? ' — ' + v.name : ''} is sold out.`);
      lines.push({ variant: { id: v.id, name: v.name, price_override: v.price_override }, product: p, quantity: it.quantity });
    }
    const cart = priceCart(lines, cat.promotions);
    const f = body.fulfilment || {};
    const codeError = body.code ? 'Discount codes are not part of the prototype.' : null;
    const delivery = f.method === 'delivery' && f.state ? resolveDelivery({ state: f.state, city: f.city, area: f.area, rates: cat.rates, fulfilment: cat.settings.fulfilment, subtotal: cart.subtotal, weight: 0 }) : null;
    const fee = delivery?.status === 'ok' ? delivery.fee : 0;
    return {
      lines: cart.lines.map((l) => ({ variant_id: l.variant.id, product_name: l.product.name, variant_name: l.variant.name, quantity: l.quantity, unit_regular: l.unit_regular, unit_price: l.unit_price, line_total: l.line_total, onSale: l.onSale })),
      regular: cart.regular, saleDiscount: cart.saleDiscount, subtotal: cart.subtotal, code: null, codeDiscount: 0, codeError,
      delivery, deliveryFee: fee, total: cart.subtotal + fee, storeClosed: false, storeMessage: '',
    };
  }
  if (path === '/api/checkout') {
    const priced = await previewApi('/api/price-cart', body);
    if (body.fulfilment?.method === 'delivery' && priced.delivery?.status === 'quote') return { quote_requested: true, order_number: 'PROTOTYPE (nothing sent)' };
    throw err('Prototype only: on the live site this is where the Paystack payment window opens. No payment was taken, no order was created and no stock changed.');
  }
  throw err('This part needs the live database and is not available in the prototype.');
}
