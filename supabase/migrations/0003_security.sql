-- Tyrem Beauty — row level security, privileges, storage, audit trail

-- ── Privileges: start from nothing for browser roles ───────────────────────────
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Storefront (anonymous) can read published catalogue data. Raw stock counts are NOT readable:
-- anon gets the computed `available` column only.
grant select on public.categories, public.products, public.product_images, public.delivery_rates,
                public.promotions, public.promotion_targets, public.settings to anon;
grant select (id, product_id, name, sku, price_override, available, is_published, sort_order) on public.variants to anon;

-- Signed-in admins: full access to content tables (RLS still requires is_admin()), read-only on records.
grant select, insert, update, delete on public.categories, public.products, public.variants, public.product_images,
  public.delivery_rates, public.delivery_weight_tiers, public.promotions, public.promotion_targets,
  public.discount_codes, public.settings to authenticated;
grant select on public.orders, public.order_items, public.order_events, public.payments, public.refunds,
  public.stock_movements, public.email_log, public.audit_log, public.admin_users to authenticated;

-- ── Enable RLS everywhere ───────────────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['admin_users','settings','categories','products','variants','product_images','delivery_rates','delivery_weight_tiers',
    'promotions','promotion_targets','discount_codes','orders','order_items','order_events','payments','webhook_events','refunds',
    'stock_movements','email_log','audit_log','rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- admin: read/write content
  foreach t in array array['settings','categories','products','variants','product_images','delivery_rates','delivery_weight_tiers',
    'promotions','promotion_targets','discount_codes'] loop
    execute format('create policy "admin full access" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  -- admin: read-only records (all writes go through server functions / RPCs)
  foreach t in array array['orders','order_items','order_events','payments','refunds','stock_movements','email_log','audit_log'] loop
    execute format('create policy "admin read" on public.%I for select to authenticated using (public.is_admin())', t);
  end loop;
end $$;
-- webhook_events and rate_limits: RLS on, no policies => service role only.

create policy "admin sees own row" on public.admin_users for select to authenticated using (user_id = auth.uid());

-- ── Public (anonymous) read policies: published / active / public only ──────────
create policy "public read published categories" on public.categories for select to anon using (is_published);
create policy "public read published products" on public.products for select to anon
  using (status = 'published' and not is_hidden);
create policy "public read published variants" on public.variants for select to anon
  using (is_published and exists (select 1 from public.products p where p.id = product_id and p.status = 'published' and not p.is_hidden));
create policy "public read gallery images" on public.product_images for select to anon
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published' and not p.is_hidden)
         and (variant_id is null or exists (select 1 from public.variants v where v.id = variant_id and v.is_published)));
create policy "public read enabled delivery rates" on public.delivery_rates for select to anon using (is_enabled);
create policy "public read active promotions" on public.promotions for select to anon
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy "public read active promotion targets" on public.promotion_targets for select to anon
  using (exists (select 1 from public.promotions pr where pr.id = promotion_id and pr.is_active
                 and (pr.starts_at is null or pr.starts_at <= now()) and (pr.ends_at is null or pr.ends_at > now())));
create policy "public read public settings" on public.settings for select to anon using (is_public);

-- ── Storage: public bucket for product & content images; only admins may write ──
insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true) on conflict (id) do nothing;
create policy "public read product images" on storage.objects for select using (bucket_id = 'product-images');
create policy "admin upload product images" on storage.objects for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());
create policy "admin update product images" on storage.objects for update to authenticated using (bucket_id = 'product-images' and public.is_admin());
create policy "admin delete product images" on storage.objects for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());

-- ── Audit trail for sensitive administrative changes made from the dashboard ────
create or replace function public.audit_row() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb; rid text;
begin
  if auth.uid() is null then return null; end if;   -- server-side changes are recorded in order_events / stock_movements
  if tg_op = 'DELETE' then d := jsonb_build_object('old', to_jsonb(old)); rid := coalesce(to_jsonb(old)->>'id', to_jsonb(old)->>'key');
  elsif tg_op = 'UPDATE' then d := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)); rid := coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'key');
  else d := jsonb_build_object('new', to_jsonb(new)); rid := coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'key'); end if;
  insert into public.audit_log(actor_id, actor_email, action, entity, entity_id, details)
  values (auth.uid(), auth.jwt() ->> 'email', lower(tg_op), tg_table_name, rid, d);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['products','variants','categories','settings','promotions','promotion_targets','discount_codes','delivery_rates','delivery_weight_tiers'] loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$s for each row execute function public.audit_row()', t);
  end loop;
end $$;
