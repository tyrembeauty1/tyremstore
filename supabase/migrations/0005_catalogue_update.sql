-- Tyrem Beauty — catalogue correction + shade archiving.
-- Safe to run on a fresh database (after 0004) AND on one that already ran the earlier 0004 seed. Idempotent.

-- 1. Shades can be archived (hidden from the store, kept for history) and restored later.
alter table public.variants add column if not exists is_archived boolean not null default false;
alter table public.variants drop constraint if exists archived_not_published;
alter table public.variants add constraint archived_not_published check (not (is_archived and is_published));

-- 2. Five storefront categories.
insert into public.categories (name, slug, sort_order) values
  ('Lip Gloss','lip-gloss',1), ('Lip Oils','lip-oils',2), ('Lip Care','lip-care',3),
  ('Lipliners','lipliners',4), ('Accessories','accessories',5)
on conflict (slug) do update set sort_order = excluded.sort_order;
update public.categories set name = 'Lip Gloss' where slug = 'lip-gloss' and name is distinct from 'Lip Gloss';

-- 3. Move the six products into them (only the original starter products, matched by slug).
update public.products p set category_id = c.id
from (values ('lip-gloss','lip-gloss'),('lip-oil','lip-oils'),('lip-butter','lip-care'),('lip-scrub','lip-care'),
             ('transfer-proof-lipliner','lipliners'),('silicone-lip-brush','accessories')) m(pslug, cslug)
join public.categories c on c.slug = m.cslug
where p.slug = m.pslug and p.category_id is distinct from c.id;

-- 4. Remove the superseded starter categories, but only if nothing uses them.
delete from public.categories c
where c.slug in ('lip-oil','lip-butter','lip-scrub','lipliner','lip-brush')
  and not exists (select 1 from public.products p where p.category_id = c.id)
  and not exists (select 1 from public.promotion_targets t where t.category_id = c.id);

-- 5. Lip gloss: replace the neutral "Shade 1".."Shade 10" placeholders from the earlier seed with the official names.
--    Only placeholders are renamed; anything you have already renamed or edited is left alone.
update public.variants v set name = n.name
from public.products p,
     (values (1,'Shine'),(2,'Claire'),(3,'Mocha'),(4,'Stardust'),(5,'Petal'),(6,'Flirt'),(7,'Rose'),(8,'Cherie'),(9,'Blush'),(10,'Barbie')) n(ord, name)
where p.slug = 'lip-gloss' and v.product_id = p.id and v.name = 'Shade ' || n.ord and v.sort_order = n.ord;

-- If the lip gloss has no shades at all, create the ten (unpublished, zero stock, using the product price).
insert into public.variants (product_id, name, is_published, sort_order)
select p.id, s.name, false, s.ord from public.products p,
  (values ('Shine',1),('Claire',2),('Mocha',3),('Stardust',4),('Petal',5),('Flirt',6),('Rose',7),('Cherie',8),('Blush',9),('Barbie',10)) as s(name, ord)
where p.slug = 'lip-gloss' and not exists (select 1 from public.variants v where v.product_id = p.id);

-- Same for the lipliner.
insert into public.variants (product_id, name, is_published, sort_order)
select p.id, s.name, false, s.ord from public.products p,
  (values ('Jade',1),('Nyx',2),('Ruby',3),('Noir',4)) as s(name, ord)
where p.slug = 'transfer-proof-lipliner' and not exists (select 1 from public.variants v where v.product_id = p.id);
