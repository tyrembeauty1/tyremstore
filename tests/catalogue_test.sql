-- Catalogue assertions: run after migrations 0001-0005. Raises an error if anything is wrong.
do $$
declare n int; r record;
begin
  select count(*) into n from categories; assert n = 5, 'expected 5 categories, got ' || n;
  for r in select * from (values ('lip-gloss'),('lip-oils'),('lip-care'),('lipliners'),('accessories')) v(s) loop
    assert exists (select 1 from categories where slug = r.s), 'missing category ' || r.s;
  end loop;
  select count(*) into n from products; assert n = 6, 'expected 6 products, got ' || n;
  select count(*) into n from products p join categories c on c.id = p.category_id where c.slug = 'lip-care' and p.slug in ('lip-butter','lip-scrub'); assert n = 2, 'Lip Care must hold Lip Butter and Lip Scrub';
  assert (select regular_price from products where slug='lip-gloss') = 4500;
  assert (select regular_price from products where slug='lip-oil') = 3500;
  assert (select regular_price from products where slug='lip-butter') = 4000;
  assert (select regular_price from products where slug='lip-scrub') = 3500;
  assert (select regular_price from products where slug='transfer-proof-lipliner') = 6000;
  assert (select regular_price from products where slug='silicone-lip-brush') = 1000;
  assert (select string_agg(v.name, ',' order by v.sort_order) from variants v join products p on p.id=v.product_id where p.slug='lip-gloss') = 'Shine,Claire,Mocha,Stardust,Petal,Flirt,Rose,Cherie,Blush,Barbie', 'lip gloss shades wrong';
  assert (select string_agg(v.name, ',' order by v.sort_order) from variants v join products p on p.id=v.product_id where p.slug='transfer-proof-lipliner') = 'Jade,Nyx,Ruby,Noir', 'lipliner shades wrong';
  assert not exists (select 1 from variants where name ilike '%coco%'), 'Coco must not exist';
  assert not exists (select 1 from variants where price_override is not null), 'no price overrides expected';
  assert not exists (select 1 from variants where stock_on_hand <> 0), 'no invented stock';
  assert not exists (select 1 from variants where is_published) and not exists (select 1 from products where status <> 'draft'), 'everything must start unpublished';
  -- archived shades cannot also be published
  begin
    update variants set is_archived = true, is_published = true where name = 'Shine';
    raise exception 'archive+publish should have failed';
  exception when check_violation then null; end;
  update variants set is_archived = true, is_published = false where name = 'Shine';
  update variants set is_archived = false where name = 'Shine';
  raise notice 'CATALOGUE TESTS PASSED';
end $$;
