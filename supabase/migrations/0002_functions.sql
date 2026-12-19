-- Tyrem Beauty — transaction-safe business logic.
-- Every function below is SECURITY DEFINER and executable ONLY by the service role
-- (the Netlify functions). Browsers cannot call them directly.

create or replace function public.add_order_event(p_order uuid, p_type text, p_message text, p_public boolean default false, p_actor text default 'system')
returns void language sql security definer set search_path = public as $$
  insert into public.order_events(order_id, type, message, is_public, actor) values (p_order, p_type, p_message, p_public, p_actor);
$$;

-- ── rate limiting (fixed window) ───────────────────────────────────────────────
create or replace function public.check_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare w timestamptz; c int;
begin
  w := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits(key, window_start, count) values (p_key, w, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into c;
  return c <= p_max;
end $$;

-- ── stock reservation ──────────────────────────────────────────────────────────
create or replace function public.reserve_order_stock(p_order_id uuid, p_minutes int default 30)
returns void language plpgsql security definer set search_path = public as $$
declare it record; o public.orders;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.stock_state = 'deducted' then raise exception 'ALREADY_DEDUCTED'; end if;
  if o.stock_state = 'reserved' then
    update public.orders set reservation_expires_at = now() + make_interval(mins => p_minutes) where id = p_order_id;
    return;
  end if;
  for it in select variant_id, sum(quantity)::int as q from public.order_items where order_id = p_order_id group by variant_id order by variant_id loop
    if it.variant_id is null then raise exception 'INSUFFICIENT_STOCK:unknown'; end if;
    update public.variants set stock_reserved = stock_reserved + it.q
     where id = it.variant_id and is_published and stock_on_hand - stock_reserved >= it.q;
    if not found then raise exception 'INSUFFICIENT_STOCK:%', it.variant_id; end if;
  end loop;
  update public.orders set stock_state = 'reserved', reservation_expires_at = now() + make_interval(mins => p_minutes) where id = p_order_id;
end $$;

create or replace function public.release_order_stock(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare o public.orders; it record;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or o.stock_state <> 'reserved' then return false; end if;
  for it in select variant_id, sum(quantity)::int as q from public.order_items where order_id = p_order_id and variant_id is not null group by variant_id order by variant_id loop
    update public.variants set stock_reserved = greatest(stock_reserved - it.q, 0) where id = it.variant_id;
  end loop;
  update public.orders set stock_state = 'released', reservation_expires_at = null where id = p_order_id;
  return true;
end $$;

create or replace function public.release_expired_reservations()
returns int language plpgsql security definer set search_path = public as $$
declare o record; n int := 0;
begin
  for o in select id from public.orders where stock_state = 'reserved' and reservation_expires_at < now() and payment_status = 'pending' loop
    if public.release_order_stock(o.id) then
      update public.orders set payment_status = 'abandoned' where id = o.id and payment_status = 'pending';
      update public.payments set status = 'abandoned' where order_id = o.id and status = 'pending';
      perform public.add_order_event(o.id, 'reservation_expired', 'Payment not completed in time; stock reservation released.');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ── permanent deduction (shared by website payments and manual sales) ─────────
create or replace function public._deduct_stock(p_order uuid, p_from_reservation boolean, p_kind text, p_actor text)
returns boolean language plpgsql security definer set search_path = public as $$
declare it record; remaining int;
begin
  perform 1 from public.variants where id in (select variant_id from public.order_items where order_id = p_order and variant_id is not null) order by id for update;
  if not p_from_reservation then
    if exists (
      select 1 from (select variant_id, sum(quantity) q from public.order_items where order_id = p_order group by variant_id) i
      left join public.variants v on v.id = i.variant_id
      where v.id is null or v.stock_on_hand - v.stock_reserved < i.q
    ) then return false; end if;
  end if;
  for it in
    select i.variant_id, sum(i.quantity)::int q, max(i.product_name) pn, max(i.variant_name) vn
    from public.order_items i where i.order_id = p_order and i.variant_id is not null group by i.variant_id order by i.variant_id
  loop
    if p_from_reservation then
      update public.variants set stock_on_hand = stock_on_hand - it.q, stock_reserved = stock_reserved - it.q where id = it.variant_id returning stock_on_hand into remaining;
    else
      update public.variants set stock_on_hand = stock_on_hand - it.q where id = it.variant_id returning stock_on_hand into remaining;
    end if;
    insert into public.stock_movements(variant_id, product_name, variant_name, delta, resulting_on_hand, kind, order_id, actor)
    values (it.variant_id, it.pn, it.vn, -it.q, remaining, p_kind, p_order, p_actor);
  end loop;
  update public.orders set stock_state = 'deducted', reservation_expires_at = null where id = p_order;
  return true;
end $$;

-- ── payment finalisation (idempotent; called by webhook AND verify endpoint) ─────
create or replace function public.finalize_payment(p_reference text, p_amount_kobo bigint, p_currency text, p_raw jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pay public.payments; o public.orders; ok boolean; is_quote boolean; attention boolean := false;
begin
  select * into pay from public.payments where reference = p_reference for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into o from public.orders where id = pay.order_id for update;

  if pay.status = 'success' then
    return jsonb_build_object('status', 'already_processed', 'first_time', false, 'order_id', o.id, 'order_number', o.order_number);
  end if;

  if upper(coalesce(p_currency, '')) <> 'NGN' or p_amount_kobo <> pay.amount::bigint * 100 then
    update public.payments set status = 'mismatch', raw = coalesce(p_raw, raw) where id = pay.id;
    update public.orders set needs_attention = true, attention_reason = 'Payment amount/currency did not match the order (ref ' || p_reference || '). Review in Paystack before fulfilling.' where id = o.id;
    perform public.add_order_event(o.id, 'payment_mismatch', 'Paystack reported ' || p_amount_kobo || ' kobo ' || coalesce(p_currency, '?') || ' for reference ' || p_reference);
    return jsonb_build_object('status', 'amount_mismatch', 'first_time', false, 'order_id', o.id, 'order_number', o.order_number);
  end if;

  is_quote := (o.delivery_quote_status = 'quoted');

  if o.fulfilment_status = 'cancelled' then
    attention := true;
    update public.orders set needs_attention = true, attention_reason = 'Payment received after the order was cancelled. Refund the customer.' where id = o.id;
  elsif o.stock_state = 'reserved' then
    perform public._deduct_stock(o.id, true, 'sale', 'paystack');
  elsif o.stock_state = 'deducted' then
    null; -- never deduct twice
  else
    ok := public._deduct_stock(o.id, false, 'sale', 'paystack');   -- reservation expired before the late payment arrived
    if not ok then
      attention := true;
      update public.orders set needs_attention = true, attention_reason = 'Payment received but stock was no longer available. Contact the customer or refund.' where id = o.id;
    end if;
  end if;

  update public.payments set status = 'success', paid_at = now(), raw = coalesce(p_raw, raw), method = coalesce(method, p_raw #>> '{data,channel}', p_raw #>> '{channel}') where id = pay.id;
  update public.orders set
    amount_paid = amount_paid + pay.amount,
    payment_status = 'paid',
    payment_method = coalesce(payment_method, 'Paystack'),
    fulfilment_status = case when fulfilment_status in ('awaiting_payment','awaiting_delivery_payment') then 'payment_confirmed' else fulfilment_status end,
    delivery_quote_status = case when delivery_quote_status = 'quoted' then 'paid' else delivery_quote_status end,
    sale_date = now()
  where id = o.id;
  if o.code is not null then update public.discount_codes set used_count = used_count + 1 where upper(code) = upper(o.code); end if;
  perform public.add_order_event(o.id, 'payment_confirmed', 'Payment of ₦' || pay.amount || ' confirmed (Paystack).', true);
  return jsonb_build_object('status', 'paid', 'first_time', true, 'order_id', o.id, 'order_number', o.order_number, 'is_quote_order', is_quote, 'needs_attention', attention);
end $$;

-- A failed (not abandoned) charge: release the reservation.
create or replace function public.fail_payment(p_reference text, p_raw jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare pay public.payments; o public.orders;
begin
  select * into pay from public.payments where reference = p_reference for update;
  if not found or pay.status <> 'pending' then return; end if;
  update public.payments set status = 'failed', raw = coalesce(p_raw, raw) where id = pay.id;
  select * into o from public.orders where id = pay.order_id for update;
  if o.payment_status = 'pending' then
    perform public.release_order_stock(o.id);
    update public.orders set payment_status = 'failed' where id = o.id;
    perform public.add_order_event(o.id, 'payment_failed', 'Payment attempt failed.');
  end if;
end $$;

-- ── manual sales ───────────────────────────────────────────────────────────────
create or replace function public._recalc_manual_payment(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  update public.orders set payment_status = case
      when amount_paid >= total then 'paid' when amount_paid > 0 then 'partially_paid' else 'unpaid' end
  where id = p_order and refunded_total = 0;
end $$;

create or replace function public.admin_create_manual_sale(p jsonb, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o_id uuid; it record; v record; qty int; price int; reg int; sub int := 0; regsum int := 0;
  disc int; dfee int; tot int; recv int; chan text; sdate timestamptz; pin text; ono text; fm text;
begin
  chan := coalesce(nullif(p->>'channel', ''), 'other');
  if chan not in ('whatsapp','instagram','tiktok','physical','other') then raise exception 'INVALID_CHANNEL'; end if;
  if coalesce(jsonb_array_length(p->'items'), 0) = 0 then raise exception 'NO_ITEMS'; end if;
  if coalesce(trim(p->>'customer_name'), '') = '' then raise exception 'CUSTOMER_NAME_REQUIRED'; end if;
  sdate := coalesce(nullif(p->>'sale_date', '')::timestamptz, now());
  disc := coalesce(nullif(p->>'discount', '')::int, 0);
  dfee := coalesce(nullif(p->>'delivery_fee', '')::int, 0);
  if disc < 0 or dfee < 0 then raise exception 'INVALID_AMOUNT'; end if;
  fm := coalesce(nullif(p->>'fulfilment_method', ''), case when chan = 'physical' then 'pickup' else 'delivery' end);

  insert into public.orders(channel, is_manual, customer_name, email, phone, fulfilment_method, ship_street, customer_notes, sale_date,
                            payment_method, payment_status, fulfilment_status, delivery_quote_status)
  values (chan, true, trim(p->>'customer_name'), nullif(trim(coalesce(p->>'email','')), ''), nullif(trim(coalesce(p->>'phone','')), ''), fm,
          nullif(p->>'address', ''), nullif(p->>'notes', ''), sdate, nullif(p->>'payment_method', ''), 'unpaid',
          case when chan = 'physical' then 'collected' else 'preparing' end, 'none')
  returning id, order_number into o_id, ono;

  for it in select value from jsonb_array_elements(p->'items') loop
    qty := (it.value->>'quantity')::int; price := (it.value->>'unit_price')::int;
    if qty is null or qty <= 0 or price is null or price < 0 then raise exception 'INVALID_ITEM'; end if;
    select v2.id, v2.name as vname, v2.price_override, pr.id as pid, pr.name as pname, pr.regular_price
      into v from public.variants v2 join public.products pr on pr.id = v2.product_id where v2.id = (it.value->>'variant_id')::uuid;
    if not found then raise exception 'VARIANT_NOT_FOUND'; end if;
    reg := coalesce(v.price_override, v.regular_price);
    insert into public.order_items(order_id, product_id, variant_id, product_name, variant_name, unit_price_regular, unit_price, quantity, line_total)
    values (o_id, v.pid, v.id, v.pname, v.vname, reg, price, qty, price * qty);
    sub := sub + price * qty; regsum := regsum + reg * qty;
  end loop;
  if disc > sub then raise exception 'DISCOUNT_EXCEEDS_SUBTOTAL'; end if;
  tot := sub - disc + dfee;
  recv := case coalesce(p->>'payment_status', 'unpaid')
            when 'paid' then coalesce(nullif(p->>'amount_received', '')::int, tot)
            when 'partially_paid' then coalesce(nullif(p->>'amount_received', '')::int, 0)
            else 0 end;
  if recv < 0 or recv > tot then raise exception 'INVALID_AMOUNT_RECEIVED'; end if;

  if not public._deduct_stock(o_id, false, 'manual_sale', p_actor) then raise exception 'INSUFFICIENT_STOCK'; end if;

  update public.orders set items_regular_total = regsum, sale_discount_total = greatest(regsum - sub, 0), subtotal = sub,
    manual_discount_total = disc, discount_total = disc, delivery_fee = dfee, total = tot, amount_paid = recv where id = o_id;
  if recv > 0 then
    insert into public.payments(order_id, provider, reference, amount, status, method, paid_at, note)
    values (o_id, 'manual', 'MAN-' || gen_random_uuid(), recv, 'success', nullif(p->>'payment_method', ''), sdate, 'Recorded at time of sale');
  end if;
  perform public._recalc_manual_payment(o_id);
  perform public.add_order_event(o_id, 'manual_sale', 'Manual sale recorded via ' || chan || ' by ' || coalesce(p_actor, 'admin'), false, p_actor);
  return jsonb_build_object('order_id', o_id, 'order_number', ono, 'total', tot, 'amount_paid', recv);
end $$;

create or replace function public.admin_add_payment(p_order_id uuid, p_amount int, p_method text, p_note text, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if not o.is_manual then raise exception 'ONLY_MANUAL_SALES'; end if;
  if o.fulfilment_status = 'cancelled' then raise exception 'ORDER_CANCELLED'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if p_amount > o.total - o.amount_paid then raise exception 'EXCEEDS_BALANCE'; end if;
  insert into public.payments(order_id, provider, reference, amount, status, method, paid_at, note)
  values (p_order_id, 'manual', 'MAN-' || gen_random_uuid(), p_amount, 'success', p_method, now(), p_note);
  update public.orders set amount_paid = amount_paid + p_amount, payment_method = coalesce(p_method, payment_method) where id = p_order_id;
  perform public._recalc_manual_payment(p_order_id);
  perform public.add_order_event(p_order_id, 'payment_recorded', 'Payment of ₦' || p_amount || ' recorded (' || coalesce(p_method, 'n/a') || ').', false, p_actor);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_edit_manual_amounts(p_order_id uuid, p_discount int, p_delivery_fee int, p_actor text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; t int;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or not o.is_manual then raise exception 'ONLY_MANUAL_SALES'; end if;
  if o.fulfilment_status = 'cancelled' then raise exception 'ORDER_CANCELLED'; end if;
  if p_discount < 0 or p_delivery_fee < 0 or p_discount > o.subtotal then raise exception 'INVALID_AMOUNT'; end if;
  t := o.subtotal - p_discount + p_delivery_fee;
  if t < o.amount_paid then raise exception 'TOTAL_BELOW_AMOUNT_PAID'; end if;
  update public.orders set manual_discount_total = p_discount, discount_total = p_discount, delivery_fee = p_delivery_fee, total = t where id = p_order_id;
  perform public._recalc_manual_payment(p_order_id);
  perform public.add_order_event(p_order_id, 'amounts_corrected', 'Discount set to ₦' || p_discount || ', delivery fee to ₦' || p_delivery_fee || '.', false, p_actor);
end $$;

-- ── cancellation, refunds, stock adjustments ───────────────────────────────────
create or replace function public.admin_cancel_order(p_order_id uuid, p_reason text, p_restock boolean, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders; it record; remaining int;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.fulfilment_status = 'cancelled' then raise exception 'ALREADY_CANCELLED'; end if;
  if o.stock_state = 'reserved' then
    perform public.release_order_stock(p_order_id);
  elsif o.stock_state = 'deducted' and p_restock then
    for it in select i.variant_id, sum(i.quantity - i.restocked_qty)::int q, max(i.product_name) pn, max(i.variant_name) vn
              from public.order_items i where i.order_id = p_order_id and i.variant_id is not null group by i.variant_id order by i.variant_id loop
      if it.q > 0 then
        update public.variants set stock_on_hand = stock_on_hand + it.q where id = it.variant_id returning stock_on_hand into remaining;
        insert into public.stock_movements(variant_id, product_name, variant_name, delta, resulting_on_hand, kind, reason, order_id, actor)
        values (it.variant_id, it.pn, it.vn, it.q, remaining, 'cancellation_return', p_reason, p_order_id, p_actor);
      end if;
    end loop;
    update public.order_items set restocked_qty = quantity where order_id = p_order_id;
    update public.orders set stock_state = 'returned' where id = p_order_id;
  end if;
  update public.orders set fulfilment_status = 'cancelled', cancelled_at = now(),
    payment_status = case when payment_status = 'pending' then 'abandoned' else payment_status end where id = p_order_id;
  update public.payments set status = 'abandoned' where order_id = p_order_id and status = 'pending';
  perform public.add_order_event(p_order_id, 'cancelled', 'Order cancelled' || coalesce(': ' || nullif(p_reason, ''), '.'), true, p_actor);
  return jsonb_build_object('ok', true, 'amount_paid', o.amount_paid, 'refunded_total', o.refunded_total);
end $$;

-- p_restock: [{ "order_item_id": uuid, "quantity": n }]  — only items the admin authorises
create or replace function public.admin_record_refund(p_order_id uuid, p_amount int, p_reason text, p_restock jsonb, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders; r record; item public.order_items; qty int; remaining int; any_restock boolean := false; new_total int;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if o.refunded_total + p_amount > o.amount_paid then raise exception 'REFUND_EXCEEDS_AMOUNT_PAID'; end if;
  for r in select value from jsonb_array_elements(coalesce(p_restock, '[]'::jsonb)) loop
    qty := (r.value->>'quantity')::int;
    if qty is null or qty <= 0 then continue; end if;
    select * into item from public.order_items where id = (r.value->>'order_item_id')::uuid and order_id = p_order_id for update;
    if not found then raise exception 'ITEM_NOT_IN_ORDER'; end if;
    if qty > item.quantity - item.restocked_qty then raise exception 'RESTOCK_EXCEEDS_PURCHASED'; end if;
    if item.variant_id is not null and o.stock_state in ('deducted') then
      update public.variants set stock_on_hand = stock_on_hand + qty where id = item.variant_id returning stock_on_hand into remaining;
      insert into public.stock_movements(variant_id, product_name, variant_name, delta, resulting_on_hand, kind, reason, order_id, actor)
      values (item.variant_id, item.product_name, item.variant_name, qty, remaining, 'refund_restock', p_reason, p_order_id, p_actor);
      update public.order_items set restocked_qty = restocked_qty + qty where id = item.id;
      any_restock := true;
    end if;
  end loop;
  insert into public.refunds(order_id, amount, reason, restocked, actor) values (p_order_id, p_amount, p_reason, any_restock, p_actor);
  new_total := o.refunded_total + p_amount;
  update public.orders set refunded_total = new_total,
    payment_status = case when new_total >= amount_paid then 'refunded' else 'partially_refunded' end,
    fulfilment_status = case when new_total >= amount_paid and fulfilment_status <> 'cancelled' then 'refunded' else fulfilment_status end,
    needs_attention = case when fulfilment_status = 'cancelled' then false else needs_attention end
  where id = p_order_id;
  perform public.add_order_event(p_order_id, 'refund', 'Refund of ₦' || p_amount || ' recorded' || coalesce(': ' || nullif(p_reason, ''), '.'), true, p_actor);
  return jsonb_build_object('ok', true, 'refunded_total', new_total, 'restocked', any_restock);
end $$;

create or replace function public.admin_adjust_stock(p_variant_id uuid, p_delta int, p_kind text, p_reason text, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v record; remaining int;
begin
  if p_kind not in ('restock','adjustment','initial') then raise exception 'INVALID_KIND'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'INVALID_QUANTITY'; end if;
  if p_kind = 'restock' and p_delta < 0 then raise exception 'RESTOCK_MUST_BE_POSITIVE'; end if;
  if p_kind = 'adjustment' and coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select v2.id, v2.name vname, pr.name pname into v from public.variants v2 join public.products pr on pr.id = v2.product_id where v2.id = p_variant_id for update of v2;
  if not found then raise exception 'VARIANT_NOT_FOUND'; end if;
  begin
    update public.variants set stock_on_hand = stock_on_hand + p_delta where id = p_variant_id returning stock_on_hand into remaining;
  exception when check_violation then raise exception 'STOCK_CANNOT_GO_BELOW_RESERVED_OR_ZERO';
  end;
  insert into public.stock_movements(variant_id, product_name, variant_name, delta, resulting_on_hand, kind, reason, actor)
  values (p_variant_id, v.pname, v.vname, p_delta, remaining, p_kind, p_reason, p_actor);
  return jsonb_build_object('stock_on_hand', remaining);
end $$;

-- ── revoke everything from browser roles; only the service role may call these ──
do $$ declare f text; begin
  foreach f in array array[
    'add_order_event(uuid,text,text,boolean,text)','check_rate_limit(text,int,int)','reserve_order_stock(uuid,int)','release_order_stock(uuid)',
    'release_expired_reservations()','_deduct_stock(uuid,boolean,text,text)','finalize_payment(text,bigint,text,jsonb)','fail_payment(text,jsonb)',
    '_recalc_manual_payment(uuid)','admin_create_manual_sale(jsonb,text)','admin_add_payment(uuid,int,text,text,text)',
    'admin_edit_manual_amounts(uuid,int,int,text)','admin_cancel_order(uuid,text,boolean,text)','admin_record_refund(uuid,int,text,jsonb,text)',
    'admin_adjust_stock(uuid,int,text,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
grant execute on function public.is_admin() to anon, authenticated, service_role;
