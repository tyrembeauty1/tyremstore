\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
-- fixtures: publish lip oil with 5 units
update products set status='published' where slug='lip-oil';
update variants set is_published=true, stock_on_hand=5 where product_id=(select id from products where slug='lip-oil');

create temp table ctx as select (select id from variants where product_id=(select id from products where slug='lip-oil')) vid;
create or replace function pg_temp.mk_order(q int, price int default 3500) returns uuid language plpgsql as $$
declare oid uuid; vid uuid := (select vid from ctx);
begin
  insert into orders(customer_name,email,subtotal,total,items_regular_total) values ('Test','t@example.com',q*price,q*price,q*price) returning id into oid;
  insert into order_items(order_id,product_id,variant_id,product_name,unit_price_regular,unit_price,quantity,line_total)
    values (oid,(select product_id from variants where id=vid),vid,'Lip Oil',price,price,q,q*price);
  return oid;
end $$;
create or replace function pg_temp.mk_pay(oid uuid, ref text, amt int) returns void language sql as $$
  insert into payments(order_id,reference,amount) values (oid,ref,amt); $$;
create or replace function pg_temp.stock() returns text language sql as $$
  select stock_on_hand||'/'||stock_reserved from variants where id=(select vid from ctx) $$;

do $$ declare o1 uuid; r jsonb; begin
  -- 1. reserve + finalize + idempotency
  o1 := pg_temp.mk_order(2); perform reserve_order_stock(o1, 30);
  assert pg_temp.stock() = '5/2', 'reserve: '||pg_temp.stock();
  perform pg_temp.mk_pay(o1,'REF1',7000);
  r := finalize_payment('REF1', 700000, 'NGN', '{}'::jsonb);
  assert r->>'status'='paid' and (r->>'first_time')::boolean, 'first finalize';
  assert pg_temp.stock() = '3/0', 'deducted once: '||pg_temp.stock();
  r := finalize_payment('REF1', 700000, 'NGN', '{}'::jsonb);
  assert r->>'status'='already_processed' and not (r->>'first_time')::boolean, 'dup finalize';
  assert pg_temp.stock() = '3/0', 'no double deduct';
  assert (select amount_paid from orders where id=o1)=7000 and (select payment_status from orders where id=o1)='paid', 'order paid once';
  assert (select count(*) from stock_movements where order_id=o1)=1, 'one movement';
end $$;

do $$ declare o uuid; r jsonb; begin
  -- 2. amount mismatch never marks paid, no deduction
  o := pg_temp.mk_order(1); perform reserve_order_stock(o); perform pg_temp.mk_pay(o,'REF2',3500);
  r := finalize_payment('REF2', 100, 'NGN', '{}'::jsonb);
  assert r->>'status'='amount_mismatch', 'mismatch';
  assert (select payment_status from orders where id=o)='pending' and (select needs_attention from orders where id=o), 'still pending + flagged';
  r := finalize_payment('REF2', 350000, 'USD', '{}'::jsonb);
  assert r->>'status'<>'paid', 'currency mismatch after mismatch must not pay (payment already mismatch status -> re-check)';
end $$;

do $$ declare o uuid; begin
  -- 3. cannot reserve more than available (stock now 3/1 after test 2 reserved 1)
  o := pg_temp.mk_order(5);
  begin perform reserve_order_stock(o); assert false, 'should have failed';
  exception when others then assert sqlerrm like 'INSUFFICIENT_STOCK%', 'oversell blocked: '||sqlerrm; end;
  assert pg_temp.stock() = '3/1', 'nothing partially reserved: '||pg_temp.stock();
end $$;

do $$ declare o uuid; r jsonb; n int; begin
  -- 4. expired reservation released; late payment still deducts when stock exists
  o := pg_temp.mk_order(2); perform reserve_order_stock(o, 30); perform pg_temp.mk_pay(o,'REF4',7000);
  update orders set reservation_expires_at = now() - interval '1 minute' where id=o;
  n := release_expired_reservations();
  assert n>=1 and (select stock_state from orders where id=o)='released' and (select payment_status from orders where id=o)='abandoned', 'expired released';
  r := finalize_payment('REF4', 700000, 'NGN', '{}');
  assert r->>'status'='paid', 'late payment accepted';
  assert (select stock_state from orders where id=o)='deducted' and pg_temp.stock()='1/1', 'late payment deducted: '||pg_temp.stock();
  assert not (select needs_attention from orders where id=o), 'not flagged';
end $$;

do $$ declare o uuid; r jsonb; begin
  -- 5. late payment with NO stock left => paid but flagged, stock never negative
  update variants set stock_on_hand=1, stock_reserved=0 where id=(select vid from ctx);
  o := pg_temp.mk_order(3); perform pg_temp.mk_pay(o,'REF5',10500);
  r := finalize_payment('REF5', 1050000, 'NGN', '{}');
  assert (r->>'needs_attention')::boolean, 'flagged for refund';
  assert pg_temp.stock()='1/0', 'stock untouched';
  update variants set stock_on_hand=10, stock_reserved=0 where id=(select vid from ctx);
end $$;

do $$ declare r jsonb; oid uuid; ono text; begin
  -- 6. manual sale: partial payment, add payment, no double deduction, cancel returns stock
  r := admin_create_manual_sale(jsonb_build_object('customer_name','Ada','channel','whatsapp','payment_method','Bank transfer','payment_status','partially_paid','amount_received',2000,'discount',500,'delivery_fee',1000,
        'items', jsonb_build_array(jsonb_build_object('variant_id',(select vid from ctx),'quantity',2,'unit_price',3500))), 'tester');
  oid := (r->>'order_id')::uuid;
  assert (select total from orders where id=oid)=7500, 'total = 7000-500+1000';
  assert (select payment_status from orders where id=oid)='partially_paid', 'partial';
  assert pg_temp.stock()='8/0', 'manual deducted '||pg_temp.stock();
  perform admin_add_payment(oid, 5500, 'Cash', null, 'tester');
  assert (select payment_status from orders where id=oid)='paid' and (select amount_paid from orders where id=oid)=7500, 'fully paid';
  assert pg_temp.stock()='8/0', 'payments never re-deduct';
  begin perform admin_add_payment(oid, 1, 'Cash', null, 't'); assert false; exception when others then assert sqlerrm='EXCEEDS_BALANCE', sqlerrm; end;
  -- oversell via manual sale blocked
  begin perform admin_create_manual_sale(jsonb_build_object('customer_name','X','channel','other','items', jsonb_build_array(jsonb_build_object('variant_id',(select vid from ctx),'quantity',99,'unit_price',1))),'t'); assert false;
  exception when others then assert sqlerrm like 'INSUFFICIENT_STOCK%', sqlerrm; end;
  assert pg_temp.stock()='8/0', 'failed manual sale left no trace';
  assert (select count(*) from orders where customer_name='X')=0, 'failed sale rolled back order row';
  -- 7. partial refund with restock of 1 unit, then cancel returns the rest
  r := admin_record_refund(oid, 3000, 'Customer returned 1', jsonb_build_array(jsonb_build_object('order_item_id',(select id from order_items where order_id=oid),'quantity',1)), 'tester');
  assert (select payment_status from orders where id=oid)='partially_refunded', 'partial refund status';
  assert pg_temp.stock()='9/0', 'restocked 1';
  begin perform admin_record_refund(oid, 99999, 'x', null, 't'); assert false; exception when others then assert sqlerrm='REFUND_EXCEEDS_AMOUNT_PAID', sqlerrm; end;
  begin perform admin_record_refund(oid, 100, 'x', jsonb_build_array(jsonb_build_object('order_item_id',(select id from order_items where order_id=oid),'quantity',5)), 't'); assert false; exception when others then assert sqlerrm='RESTOCK_EXCEEDS_PURCHASED', sqlerrm; end;
  perform admin_cancel_order(oid, 'test', true, 'tester');
  assert pg_temp.stock()='10/0', 'cancel returned remaining unit only: '||pg_temp.stock();
  begin perform admin_cancel_order(oid,'again',true,'t'); assert false; exception when others then assert sqlerrm='ALREADY_CANCELLED', sqlerrm; end;
end $$;

do $$ begin
  -- 8. stock adjustments: reason required, never negative, cannot drop below reserved
  perform admin_adjust_stock((select vid from ctx), 5, 'restock', 'new batch', 'tester');
  assert pg_temp.stock()='15/0';
  begin perform admin_adjust_stock((select vid from ctx), -100, 'adjustment', 'damaged', 't'); assert false; exception when others then assert sqlerrm like 'STOCK_CANNOT%', sqlerrm; end;
  begin perform admin_adjust_stock((select vid from ctx), -1, 'adjustment', '', 't'); assert false; exception when others then assert sqlerrm='REASON_REQUIRED', sqlerrm; end;
end $$;

do $$ begin
  -- 9. rate limiter
  assert check_rate_limit('k1',2,60) and check_rate_limit('k1',2,60) and not check_rate_limit('k1',2,60), 'rate limit';
end $$;
rollback;
select 'DB LOGIC TESTS PASSED' as result;
