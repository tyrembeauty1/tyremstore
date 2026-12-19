-- Tyrem Beauty — core schema (phase one)
-- All money is stored as whole Nigerian naira (integer). Paystack amounts are naira * 100 (kobo).
create extension if not exists pgcrypto;

-- ───────────────────────── admin identity ─────────────────────────
create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ───────────────────────── content & settings ─────────────────────────
create table public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,  -- public rows are readable by the storefront
  updated_at timestamptz not null default now()
);

-- ───────────────────────── catalogue ─────────────────────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  sort_order int not null default 0,
  is_published boolean not null default true,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  ingredients text,
  directions text,
  regular_price integer not null check (regular_price >= 0),
  has_shades boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  is_hidden boolean not null default false,          -- temporarily hide
  is_new boolean not null default false,
  is_bestseller boolean not null default false,
  is_coming_soon boolean not null default false,
  is_featured boolean not null default false,
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  weight_grams integer check (weight_grams is null or weight_grams >= 0),
  sort_order int not null default 0,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.products(category_id);
create index on public.products(status);

-- Every product has >= 1 variant. Products without shades have one "default" variant (name null).
create table public.variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text,                                   -- shade name; null for a no-shade product
  sku text,
  price_override integer check (price_override is null or price_override >= 0),
  stock_on_hand integer not null default 0,
  stock_reserved integer not null default 0,
  available integer generated always as (greatest(stock_on_hand - stock_reserved, 0)) stored,
  low_stock_threshold integer check (low_stock_threshold is null or low_stock_threshold >= 0),
  low_stock_alerted boolean not null default false,
  is_published boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_never_negative check (stock_on_hand >= 0 and stock_reserved >= 0),
  constraint reserved_within_stock check (stock_reserved <= stock_on_hand)
);
create index on public.variants(product_id);

-- Gallery: variant_id set => that shade's own gallery. variant_id null => product-level gallery.
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.variants(id) on delete cascade,
  url text not null,
  thumb_url text,
  storage_path text,
  alt text,
  sort_order int not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.product_images(product_id);
create index on public.product_images(variant_id);

-- ───────────────────────── delivery ─────────────────────────
-- Most specific enabled row wins: state+city+area, then state+city, then state.
-- A row with no fee and no weight tiers means "quotation required".
create table public.delivery_rates (
  id uuid primary key default gen_random_uuid(),
  state text not null,
  city text,
  area text,
  fee integer check (fee is null or fee >= 0),
  min_days integer,
  max_days integer,
  is_enabled boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.delivery_rates(lower(state));

create table public.delivery_weight_tiers (
  id uuid primary key default gen_random_uuid(),
  rate_id uuid not null references public.delivery_rates(id) on delete cascade,
  up_to_grams integer not null check (up_to_grams > 0),
  fee integer not null check (fee >= 0)
);

-- ───────────────────────── promotions ─────────────────────────
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('percent','fixed','price')),
  value integer not null default 0 check (value >= 0),      -- percent (1-100) or naira off; ignored for 'price'
  scope text not null default 'all' check (scope in ('all','selected')),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default false,
  show_countdown boolean not null default false,
  banner_enabled boolean not null default false,
  banner_title text,
  banner_text text,
  banner_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.promotion_targets (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  variant_id uuid references public.variants(id) on delete cascade,
  custom_price integer check (custom_price is null or custom_price >= 0),
  check (num_nonnulls(product_id, category_id, variant_id) = 1)
);
create index on public.promotion_targets(promotion_id);

create table public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  description text,
  kind text not null check (kind in ('percent','fixed')),
  value integer not null check (value > 0),
  min_subtotal integer not null default 0,
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit integer,
  used_count integer not null default 0,
  allow_with_sales boolean not null default false,   -- may be combined with sale prices
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index discount_codes_code_uq on public.discount_codes(upper(code));

-- ───────────────────────── orders ─────────────────────────
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('TB-' || nextval('public.order_number_seq')),
  access_token text not null default encode(gen_random_bytes(18), 'hex'),
  channel text not null default 'website' check (channel in ('website','whatsapp','instagram','tiktok','physical','other')),
  is_manual boolean not null default false,

  customer_name text not null,
  email text,
  phone text,

  fulfilment_method text not null default 'delivery' check (fulfilment_method in ('delivery','pickup','own_rider')),
  ship_state text, ship_city text, ship_area text, ship_street text, ship_house_number text, ship_landmark text,
  recipient_phone text,
  est_days_min int, est_days_max int,

  items_regular_total integer not null default 0,    -- sum of regular price * qty
  sale_discount_total integer not null default 0,    -- savings from promotions
  subtotal integer not null default 0,               -- sum of line totals (after sale prices)
  code text,
  code_discount_total integer not null default 0,
  manual_discount_total integer not null default 0,
  discount_total integer not null default 0,         -- code + manual
  delivery_fee integer not null default 0,
  total integer not null default 0,                  -- subtotal - discount_total + delivery_fee

  amount_paid integer not null default 0,
  refunded_total integer not null default 0,
  payment_method text,
  payment_status text not null default 'pending'
    check (payment_status in ('pending','paid','partially_paid','unpaid','failed','abandoned','refunded','partially_refunded')),
  fulfilment_status text not null default 'awaiting_payment'
    check (fulfilment_status in ('awaiting_payment','payment_confirmed','awaiting_delivery_quotation','awaiting_delivery_payment',
      'preparing','ready_for_pickup','ready_for_own_dispatch','dispatched','delivered','collected','cancelled','refunded')),
  delivery_quote_status text not null default 'none' check (delivery_quote_status in ('none','requested','quoted','paid')),

  stock_state text not null default 'none' check (stock_state in ('none','reserved','deducted','released','returned')),
  reservation_expires_at timestamptz,
  needs_attention boolean not null default false,
  attention_reason text,

  courier text, tracking_number text, dispatched_at timestamptz,
  delivery_notes text,            -- may be shown to the customer
  customer_notes text,            -- order notes written by the customer
  internal_notes text,
  sale_date timestamptz not null default now(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.orders(sale_date);
create index on public.orders(lower(email));
create index on public.orders(payment_status, fulfilment_status);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.variants(id) on delete set null,
  product_name text not null,          -- snapshots: survive archiving / renaming / deleting
  variant_name text,
  unit_price_regular integer not null,
  unit_price integer not null,         -- the price actually charged
  quantity integer not null check (quantity > 0),
  line_total integer not null,
  promotion_name text,
  restocked_qty integer not null default 0
);
create index on public.order_items(order_id);
create index on public.order_items(variant_id);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  type text not null,
  message text,
  is_public boolean not null default false,   -- shown on customer tracking page
  actor text,
  created_at timestamptz not null default now()
);
create index on public.order_events(order_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null default 'paystack' check (provider in ('paystack','manual')),
  reference text not null unique,
  amount integer not null check (amount >= 0),      -- naira
  currency text not null default 'NGN',
  status text not null default 'pending' check (status in ('pending','success','failed','abandoned','mismatch')),
  method text,
  note text,
  raw jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.payments(order_id);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_key text not null,
  event_type text,
  received_at timestamptz not null default now(),
  unique (provider, event_key)
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount integer not null check (amount > 0),
  reason text,
  restocked boolean not null default false,
  actor text,
  created_at timestamptz not null default now()
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid references public.variants(id) on delete set null,
  product_name text,
  variant_name text,
  delta integer not null,
  resulting_on_hand integer,
  kind text not null check (kind in ('sale','manual_sale','restock','adjustment','cancellation_return','refund_restock','initial')),
  reason text,
  order_id uuid references public.orders(id) on delete set null,
  actor text,
  created_at timestamptz not null default now()
);
create index on public.stock_movements(variant_id, created_at desc);

create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text unique,
  to_email text not null,
  template text not null,
  subject text not null,
  html text,
  order_id uuid references public.orders(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','sent','failed')),
  error text,
  attempts int not null default 0,
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

-- updated_at triggers
do $$ declare t text; begin
  foreach t in array array['categories','products','variants','delivery_rates','promotions','orders'] loop
    execute format('create trigger trg_%1$s_touch before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;
