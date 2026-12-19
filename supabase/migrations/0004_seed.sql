-- Tyrem Beauty — starter data. Only facts supplied by the business are used.
-- All products and shades are seeded UNPUBLISHED (draft) with zero stock; publish them from Admin > Products.

insert into public.categories (name, slug, sort_order) values
  ('Lip Gloss','lip-gloss',1), ('Lip Oils','lip-oils',2), ('Lip Care','lip-care',3),
  ('Lipliners','lipliners',4), ('Accessories','accessories',5)
on conflict (slug) do nothing;

insert into public.products (category_id, name, slug, regular_price, has_shades, status, sort_order)
select c.id, p.name, p.slug, p.price, p.shades, 'draft', p.ord
from (values
  ('lip-gloss','Lip Gloss','lip-gloss',4500,true,1),
  ('lip-oils','Lip Oil','lip-oil',3500,false,2),
  ('lip-care','Lip Butter','lip-butter',4000,false,3),
  ('lip-care','Lip Scrub','lip-scrub',3500,false,4),
  ('lipliners','Transfer Proof Lipliner','transfer-proof-lipliner',6000,true,5),
  ('accessories','Silicone Lip Brush','silicone-lip-brush',1000,false,6)
) as p(cat, name, slug, price, shades, ord)
join public.categories c on c.slug = p.cat
on conflict (slug) do nothing;

-- Official shades (supplied by the business). All start UNPUBLISHED with ZERO stock and no price override:
-- each shade uses its product's regular price (Lip Gloss 4,500; Lipliner 6,000) until you change it in Admin.
-- "Coco" is deliberately not included: it is unavailable until further notice.
insert into public.variants (product_id, name, is_published, sort_order)
select p.id, s.name, false, s.ord from public.products p,
  (values ('Shine',1),('Claire',2),('Mocha',3),('Stardust',4),('Petal',5),('Flirt',6),('Rose',7),('Cherie',8),('Blush',9),('Barbie',10)) as s(name, ord)
where p.slug = 'lip-gloss' and not exists (select 1 from public.variants v where v.product_id = p.id);

insert into public.variants (product_id, name, is_published, sort_order)
select p.id, s.name, false, s.ord from public.products p,
  (values ('Jade',1),('Nyx',2),('Ruby',3),('Noir',4)) as s(name, ord)
where p.slug = 'transfer-proof-lipliner' and not exists (select 1 from public.variants v where v.product_id = p.id);

-- Single default variant for products without shades
insert into public.variants (product_id, name, is_published)
select p.id, null, false from public.products p
where not p.has_shades and not exists (select 1 from public.variants v where v.product_id = p.id);

-- ── Settings ────────────────────────────────────────────────────────────────────
insert into public.settings (key, is_public, value) values
('brand_expression', true, '{"text":"A little luxury for your lips.","visible":true}'),
('hero', true, '{"eyebrow":"","headline":"Tyrem Beauty","support":"Lip care and beauty from Nigeria.","cta_label":"Shop now","cta_link":"/shop","image_url":""}'),
('announcement', true, '{"enabled":false,"text":"","link":""}'),
('contact', true, '{"email":"hello@tyrembeauty.com.ng","whatsapp":"08122866488","whatsapp_link":"https://wa.me/2348122866488","instagram_handle":"@tyrembeauty_","instagram":"https://www.instagram.com/tyrembeauty_"}'),
('about', true, '{"title":"About Tyrem Beauty","body":"Tyrem Beauty is a Nigerian lip care and beauty brand.","image_url":""}'),
('homepage', true, '{"featured_product_ids":[],"show_categories":true,"show_new":true,"show_best":true,"banners":[]}'),
('fulfilment', true, '{"home_delivery_enabled":true,"pickup_enabled":true,"own_rider_enabled":true,"pickup_days":[],"pickup_hours":{"open":"08:00","close":"18:00"},"pickup_closures":[],"lagos_days":{"min":1,"max":2},"other_days":{"min":3,"max":5},"free_delivery":{"enabled":false,"min_subtotal":0,"label":"Free delivery","starts_at":null,"ends_at":null}}'),
('store_status', true, '{"closed":false,"message":""}'),
('seo', true, '{"home_title":"Tyrem Beauty | A little luxury for your lips","home_description":"Tyrem Beauty is a Nigerian lip care and beauty brand. Shop lip gloss, lip oil, lip butter, lip scrub, lipliner and lip brushes.","og_image":"/og-image.jpg"}'),
('faqs', true, '[
 {"q":"Do I need an account to order?","a":"No. You can check out as a guest with your name, email address and phone number."},
 {"q":"How long does delivery take?","a":"Within Lagos: 1 to 2 working days. Outside Lagos: 3 to 5 working days, depending on location."},
 {"q":"Can I pick up my order?","a":"Yes. Self pickup is free. Pickup hours are 8:00 am to 6:00 pm. We will email you when your order is ready and share the pickup address then."},
 {"q":"Can I send my own dispatch rider?","a":"Yes. Choose \"Send my own dispatch rider\" at checkout. There is no delivery fee for this option. We will email you collection instructions when your order is ready."},
 {"q":"What if my delivery location has no price yet?","a":"You can request a delivery quotation at checkout. We will confirm the delivery fee and email you a secure link to complete payment."},
 {"q":"How do I request a return or refund?","a":"Contact our customer support team by email or WhatsApp with your order number and details of your concern."}
]'),
('policy_returns', true, '{"title":"Returns and Refunds Policy","body":"If you experience any issues with your order or would like to request a return or refund, please contact our customer support team via email or WhatsApp with your order number and details of your concern.\n\nOur team will review your request and assist you accordingly."}'),
('policy_delivery', true, '{"title":"Delivery and Pickup Policy","body":"Home delivery\nWe deliver to all 36 states and the Federal Capital Territory. Delivery within Lagos takes 1 to 2 working days. Delivery outside Lagos takes 3 to 5 working days, depending on location. The delivery fee is shown at checkout before you pay. Where a delivery fee has not yet been set for your location, you can request a quotation and we will send you a secure payment link.\n\nSelf pickup\nSelf pickup is free. Pickup hours are 8:00 am to 6:00 pm. We will email you when your order is ready for collection and share the pickup address at that time.\n\nSend your own dispatch rider\nYou may arrange your own dispatch rider. There is no delivery fee for this option. We will send you collection instructions and the pickup address when your order is ready."}'),
('policy_privacy', true, '{"title":"Privacy Policy","body":"DRAFT — to be reviewed by the business owner and a qualified adviser before launch.\n\nWhat we collect\nWhen you place an order we collect your name, email address, phone number, delivery details (where applicable) and any order notes you choose to add. We collect only what is needed to process your order and provide customer support.\n\nPayments\nPayments are processed by Paystack. We do not store your card details.\n\nEmails\nWe use your email address to send order and delivery updates.\n\nContact\nFor questions about your information, email hello@tyrembeauty.com.ng."}'),
('policy_terms', true, '{"title":"Terms and Conditions","body":"DRAFT — to be reviewed by the business owner and a qualified adviser before launch.\n\nPrices are shown in Nigerian naira (₦). An order is confirmed once payment has been verified. Delivery and pickup are subject to the Delivery and Pickup Policy. Returns and refunds are handled as described in the Returns and Refunds Policy. For help, contact hello@tyrembeauty.com.ng."}'),
('pickup_private', false, '{"address":"","instructions":""}'),
('own_rider_private', false, '{"instructions":""}'),
('notifications', false, '{"admin_emails":[]}')
on conflict (key) do nothing;
