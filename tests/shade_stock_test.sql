\set ON_ERROR_STOP on
set client_min_messages = warning;
-- Run on a freshly seeded database (migrations 0001-0005). Proves per-shade stock, visibility and archive rules. Rolled back at the end.
begin;
create or replace function pg_temp.shade(p text, s text) returns uuid language sql as $$
  select v.id from variants v join products pr on pr.id = v.product_id where pr.slug = p and v.name = s $$;
create or replace function pg_temp.st(p text, s text) returns text language sql as $$
  select stock_on_hand||'/'||stock_reserved from variants where id = pg_temp.shade(p, s) $$;

-- Owner enters stock for two gloss shades only; publish product + those shades.
update products set status = 'published' where slug = 'lip-gloss';
update variants set stock_on_hand = 10, is_published = true where id in (pg_temp.shade('lip-gloss','Mocha'), pg_temp.shade('lip-gloss','Stardust'));
update variants set is_published = true where id = pg_temp.shade('lip-gloss','Barbie');   -- published but zero stock = sold out

do $$ declare o uuid; r jsonb; begin
  -- website order for Mocha only
  insert into orders(customer_name,email,subtotal,total,items_regular_total) values ('T','t@example.com',9000,9000,9000) returning id into o;
  insert into order_items(order_id,product_id,variant_id,product_name,variant_name,unit_price_regular,unit_price,quantity,line_total)
    values (o,(select id from products where slug='lip-gloss'),pg_temp.shade('lip-gloss','Mocha'),'Lip Gloss','Mocha',4500,4500,2,9000);
  perform reserve_order_stock(o, 30);
  assert pg_temp.st('lip-gloss','Mocha') = '10/2', 'Mocha reserved';
  assert pg_temp.st('lip-gloss','Stardust') = '10/0', 'Stardust untouched';
  insert into payments(order_id,reference,amount) values (o,'SHADE1',9000);
  r := finalize_payment('SHADE1', 900000, 'NGN', '{}'::jsonb);
  assert r->>'status' = 'paid', 'paid';
  assert pg_temp.st('lip-gloss','Mocha') = '8/0', 'Mocha deducted: '||pg_temp.st('lip-gloss','Mocha');
  assert pg_temp.st('lip-gloss','Stardust') = '10/0' and pg_temp.st('lip-gloss','Shine') = '0/0', 'no other shade changed';
  assert (select variant_name from order_items where order_id = o) = 'Mocha', 'shade name stored on the order line';
end $$;

do $$ declare r jsonb; begin
  -- manual sale of Stardust only
  r := admin_create_manual_sale(jsonb_build_object('customer_name','Ada','channel','whatsapp','payment_method','Cash','payment_status','paid','amount_received',4500,
        'items', jsonb_build_array(jsonb_build_object('variant_id',pg_temp.shade('lip-gloss','Stardust'),'quantity',1,'unit_price',4500))),'t');
  assert pg_temp.st('lip-gloss','Stardust') = '9/0', 'Stardust deducted by manual sale';
  assert pg_temp.st('lip-gloss','Mocha') = '8/0', 'Mocha untouched by manual sale';
end $$;

do $$ declare o uuid; begin
  -- a sold-out shade (Barbie, zero stock) can never be reserved
  insert into orders(customer_name,email,subtotal,total,items_regular_total) values ('T','t@example.com',4500,4500,4500) returning id into o;
  insert into order_items(order_id,product_id,variant_id,product_name,variant_name,unit_price_regular,unit_price,quantity,line_total)
    values (o,(select id from products where slug='lip-gloss'),pg_temp.shade('lip-gloss','Barbie'),'Lip Gloss','Barbie',4500,4500,1,4500);
  begin perform reserve_order_stock(o); assert false, 'sold out shade was reserved';
  exception when others then assert sqlerrm like 'INSUFFICIENT_STOCK%', 'unexpected: '||sqlerrm; end;
end $$;

do $$ begin
  -- visibility as the public sees it: only published shades of published products; raw stock hidden
  set local role anon;
  assert (select count(*) from variants v join products p on p.id=v.product_id where p.slug='lip-gloss') = 3, 'anon sees exactly the 3 published shades';
  assert (select count(*) from products) = 1, 'anon sees only the published product';
  begin perform stock_on_hand from variants limit 1; assert false, 'anon read raw stock';
  exception when insufficient_privilege then null; end;
  reset role;
  -- archive hides a shade and bumps it off; restore brings it back unpublished
  update variants set is_archived = true, is_published = false where id = pg_temp.shade('lip-gloss','Stardust');
  set local role anon;
  assert (select count(*) from variants v join products p on p.id=v.product_id where p.slug='lip-gloss') = 2, 'archived shade disappears';
  reset role;
  update variants set is_archived = false where id = pg_temp.shade('lip-gloss','Stardust');
  assert (select is_published from variants where id = pg_temp.shade('lip-gloss','Stardust')) = false, 'restored shade is unpublished until re-published';
  assert pg_temp.st('lip-gloss','Stardust') = '9/0', 'stock kept through archive/restore';
  -- unpublished product hides everything
  update products set status = 'draft' where slug = 'lip-gloss';
  set local role anon; assert (select count(*) from products) = 0 and (select count(*) from variants) = 0, 'draft product + shades hidden'; reset role;
end $$;
select 'SHADE STOCK TESTS PASSED' as result;
rollback;
