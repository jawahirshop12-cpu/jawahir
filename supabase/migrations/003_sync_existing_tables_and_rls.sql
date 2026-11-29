-- ============================================================================
-- FASHIONFLOW PRO — MIGRATION 003: SYNC EXISTING TABLES, MISSING COLUMNS & RLS
-- Tailored after inspecting existing database tables (categories, products, orders
-- with bigint primary keys) and adding missing tables/columns + strict RLS.
-- Run this in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. CREATE MISSING TABLES ONLY
-- ----------------------------------------------------------------------------

-- 1A. Admin Users (Server-managed credentials; blocked from public browser access)
create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  username text unique not null,
  password_hash text not null,
  role text not null default 'admin' check (role in ('admin', 'super_admin')),
  must_change_password boolean not null default false,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1B. Website Settings (Single-row storefront & Dhaka delivery configuration)
create table if not exists public.website_settings (
  id integer primary key default 1 check (id = 1),
  shop_name text not null default 'FashionFlow Pro',
  logo_url text not null default '',
  announcement_text text not null default '',
  hero_image text not null default '/hero_fashion_atelier_1791716726410.jpg',
  hero_images text[] not null default array[
    '/hero_fashion_atelier_1791716726410.jpg',
    'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80',
    'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=80',
    'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=80'
  ],
  hero_autoplay boolean not null default true,
  hero_interval_seconds integer not null default 3,
  hero_image_position text not null default 'center' check (hero_image_position in ('center', 'top', 'bottom', 'left', 'right')),
  hero_overlay_opacity integer not null default 40 check (hero_overlay_opacity between 10 and 90),
  hero_headline text not null default 'Architectural Silhouettes & Natural Fibers',
  hero_subtitle text not null default 'Curated wardrobe essentials crafted in small batches from Italian wool, Belgian flax linen, and traceable mulberry silk.',
  hero_primary_button_text text not null default 'Shop Collection',
  hero_primary_button_link text not null default '#shop',
  hero_secondary_button_text text not null default 'Explore Lookbook',
  hero_secondary_button_link text not null default '#craftsmanship',
  show_secondary_button boolean not null default true,
  featured_section_title text not null default 'Curated Wardrobe & Collections',
  featured_section_subtitle text not null default 'Discover modern tailoring, organic cotton essentials, and timeless leather goods. Filter by category or explore all pieces.',
  show_editorial_section boolean not null default true,
  editorial_title text not null default 'Small-Batch Tailoring & Material Permanence',
  editorial_text text not null default '',
  contact_phone text not null default '',
  contact_email text not null default '',
  contact_address text not null default '',
  instagram_url text not null default '',
  facebook_url text not null default '',
  pinterest_url text not null default '',
  footer_text text not null default '© 2026 FashionFlow Pro. All rights reserved.',
  shipping_fee numeric(10,2) not null default 100.00 check (shipping_fee >= 0),
  free_shipping_threshold numeric(10,2) not null default 0.00 check (free_shipping_threshold >= 0),
  enable_delivery_fee boolean not null default true,
  delivery_fee_in_dhaka numeric(10,2) not null default 100.00 check (delivery_fee_in_dhaka >= 0),
  delivery_fee_out_of_dhaka numeric(10,2) not null default 120.00 check (delivery_fee_out_of_dhaka >= 0),
  delivery_in_dhaka_label text not null default 'In Dhaka',
  delivery_out_of_dhaka_label text not null default 'Out of Dhaka',
  delivery_info text not null default '',
  return_policy text not null default '',
  currency_symbol text not null default '$',
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. ADD MISSING COLUMNS TO EXISTING TABLES (categories, products, orders)
-- Existing columns (id, name, description, price, stock, status, created_at)
-- are preserved intact.
-- ----------------------------------------------------------------------------

-- 2A. Existing table: public.categories (already has: id, name, created_at)
alter table public.categories
  add column if not exists slug text,
  add column if not exists description text not null default '',
  add column if not exists image text not null default '',
  add column if not exists display_order integer not null default 0,
  add column if not exists featured boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists categories_slug_unique_idx
  on public.categories (slug);

-- 2B. Existing table: public.products (already has: id, name, description, price, stock, created_at)
alter table public.products
  add column if not exists sku text,
  add column if not exists original_price numeric(10,2),
  add column if not exists images text[] not null default '{}',
  add column if not exists category_ids text[] not null default '{}',
  add column if not exists sizes text[] not null default '{}',
  add column if not exists colors jsonb not null default '[]'::jsonb,
  add column if not exists featured boolean not null default false,
  add column if not exists new_arrival boolean not null default false,
  add column if not exists on_sale boolean not null default false,
  add column if not exists published boolean not null default true,
  add column if not exists is_demo boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists products_sku_unique_idx
  on public.products (sku);

-- 2C. Existing table: public.orders (already has: id, status, created_at)
alter table public.orders
  add column if not exists order_number text,
  add column if not exists idempotency_key text,
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists customer_name text not null default '',
  add column if not exists customer_phone text not null default '',
  add column if not exists customer_email text,
  add column if not exists delivery_address text not null default '',
  add column if not exists city text not null default '',
  add column if not exists postal_code text,
  add column if not exists order_notes text,
  add column if not exists subtotal numeric(10,2) not null default 0,
  add column if not exists shipping_fee numeric(10,2) not null default 0,
  add column if not exists total numeric(10,2) not null default 0,
  add column if not exists delivery_zone text,
  add column if not exists is_demo boolean not null default false,
  add column if not exists checkout_source text not null default 'buy_now',
  add column if not exists items jsonb not null default '[]'::jsonb,
  add column if not exists history jsonb not null default '[]'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists orders_order_number_unique_idx
  on public.orders (order_number);

create unique index if not exists orders_idempotency_key_unique_idx
  on public.orders (idempotency_key);

-- 2D. Missing table: public.order_items (matches bigint type of public.orders.id)
do $$
declare
  v_orders_id_type text;
begin
  select data_type into v_orders_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders' and column_name = 'id';

  if to_regclass('public.order_items') is null then
    if v_orders_id_type = 'bigint' then
      execute '
        create table public.order_items (
          id uuid primary key default gen_random_uuid(),
          order_id bigint not null references public.orders(id) on delete cascade,
          product_id text not null,
          product_name text not null,
          sku text not null,
          image text not null default '''',
          size text not null default ''Standard'',
          color text not null default ''Default'',
          quantity integer not null check (quantity > 0),
          unit_price numeric(10,2) not null check (unit_price >= 0),
          line_total numeric(10,2) not null check (line_total >= 0)
        )';
    else
      execute '
        create table public.order_items (
          id uuid primary key default gen_random_uuid(),
          order_id text not null references public.orders(id) on delete cascade,
          product_id text not null,
          product_name text not null,
          sku text not null,
          image text not null default '''',
          size text not null default ''Standard'',
          color text not null default ''Default'',
          quantity integer not null check (quantity > 0),
          unit_price numeric(10,2) not null check (unit_price >= 0),
          line_total numeric(10,2) not null check (line_total >= 0)
        )';
    end if;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 3. ATOMIC VERIFIED ORDER RPC (Supports existing bigint PK & Dhaka delivery fees)
-- ----------------------------------------------------------------------------
drop function if exists public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb
);
drop function if exists public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
);

create or replace function public.create_verified_order(
  p_order_id text,
  p_order_number text,
  p_idempotency_key text,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_delivery_address text,
  p_city text,
  p_postal_code text,
  p_order_notes text,
  p_checkout_source text,
  p_items jsonb,
  p_delivery_zone text default 'In Dhaka'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_product record;
  v_existing record;
  v_settings record;
  v_subtotal numeric(10,2) := 0;
  v_shipping numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_qty integer;
  v_line_total numeric(10,2);
  v_verified_items jsonb := '[]'::jsonb;
  v_delivery_zone text := 'Free Delivery';
  v_orders_id_type text;
  v_created_order_id text;
  v_created_bigint_id bigint;
  v_prod_image text;
begin
  -- Idempotency check
  if p_idempotency_key is not null then
    select id::text as id_text, order_number, subtotal, shipping_fee, total
      into v_existing
    from public.orders
    where idempotency_key = p_idempotency_key
    limit 1;

    if found then
      return jsonb_build_object(
        'orderId', v_existing.id_text,
        'orderNumber', v_existing.order_number,
        'subtotal', v_existing.subtotal,
        'shippingFee', v_existing.shipping_fee,
        'total', v_existing.total,
        'duplicatePrevented', true
      );
    end if;
  end if;

  select * into v_settings from public.website_settings where id = 1;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty <= 0 then
      raise exception 'Invalid item quantity: %', v_qty;
    end if;

    select * into v_product
    from public.products
    where id::text = (v_item->>'productId') and coalesce(published, true) = true
    for update;

    if not found then
      raise exception 'Product % is unavailable or discontinued.', (v_item->>'productId');
    end if;

    if coalesce(v_product.stock, 0) < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, requested: %.', v_product.name, v_product.stock, v_qty;
    end if;

    update public.products
    set stock = stock - v_qty, updated_at = now()
    where id = v_product.id;

    v_line_total := (v_product.price * v_qty);
    v_subtotal := v_subtotal + v_line_total;
    v_prod_image := regexp_replace(coalesce(v_product.images[1], ''), '^/src/assets/images/', '/');

    v_verified_items := v_verified_items || jsonb_build_object(
      'productId', v_product.id::text,
      'productName', v_product.name,
      'sku', coalesce(v_product.sku, 'FFP-' || v_product.id::text),
      'image', v_prod_image,
      'size', coalesce(v_item->>'size', 'Standard'),
      'color', coalesce(v_item->>'color', 'Default'),
      'quantity', v_qty,
      'unitPrice', v_product.price,
      'lineTotal', v_line_total
    );
  end loop;

  if coalesce(v_settings.enable_delivery_fee, true) = false then
    v_shipping := 0;
    v_delivery_zone := 'Free Delivery';
  elsif p_delivery_zone is not null and (
    lower(p_delivery_zone) = 'out_of_dhaka'
    or lower(p_delivery_zone) = 'out of dhaka'
    or lower(p_delivery_zone) = lower(coalesce(v_settings.delivery_out_of_dhaka_label, 'Out of Dhaka'))
  ) then
    v_shipping := coalesce(v_settings.delivery_fee_out_of_dhaka, 120.00);
    v_delivery_zone := coalesce(v_settings.delivery_out_of_dhaka_label, 'Out of Dhaka');
  else
    v_shipping := coalesce(v_settings.delivery_fee_in_dhaka, 100.00);
    v_delivery_zone := coalesce(v_settings.delivery_in_dhaka_label, 'In Dhaka');
  end if;

  v_total := v_subtotal + v_shipping;

  select data_type into v_orders_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders' and column_name = 'id';

  if v_orders_id_type = 'bigint' then
    insert into public.orders (
      order_number, idempotency_key, customer_name, customer_phone, customer_email,
      delivery_address, city, postal_code, order_notes, subtotal, shipping_fee, total,
      delivery_zone, status, is_demo, checkout_source, items, history
    ) values (
      p_order_number, p_idempotency_key, p_customer_name, p_customer_phone, p_customer_email,
      p_delivery_address, p_city, p_postal_code, p_order_notes, v_subtotal, v_shipping, v_total,
      v_delivery_zone, 'Pending', false, p_checkout_source, v_verified_items,
      jsonb_build_array(jsonb_build_object('status', 'Pending', 'timestamp', now(), 'note', 'Order verified and confirmed in database'))
    )
    returning id into v_created_bigint_id;

    v_created_order_id := v_created_bigint_id::text;
  else
    insert into public.orders (
      id, order_number, idempotency_key, customer_name, customer_phone, customer_email,
      delivery_address, city, postal_code, order_notes, subtotal, shipping_fee, total,
      delivery_zone, status, is_demo, checkout_source, items, history
    ) values (
      p_order_id, p_order_number, p_idempotency_key, p_customer_name, p_customer_phone, p_customer_email,
      p_delivery_address, p_city, p_postal_code, p_order_notes, v_subtotal, v_shipping, v_total,
      v_delivery_zone, 'Pending', false, p_checkout_source, v_verified_items,
      jsonb_build_array(jsonb_build_object('status', 'Pending', 'timestamp', now(), 'note', 'Order verified and confirmed in database'))
    );
    v_created_order_id := p_order_id;
  end if;

  -- Persist normalized order_items rows as well
  for v_item in select * from jsonb_array_elements(v_verified_items)
  loop
    if v_orders_id_type = 'bigint' then
      insert into public.order_items (
        order_id, product_id, product_name, sku, image, size, color, quantity, unit_price, line_total
      ) values (
        v_created_bigint_id,
        v_item->>'productId',
        v_item->>'productName',
        v_item->>'sku',
        coalesce(v_item->>'image', ''),
        coalesce(v_item->>'size', 'Standard'),
        coalesce(v_item->>'color', 'Default'),
        (v_item->>'quantity')::integer,
        (v_item->>'unitPrice')::numeric,
        (v_item->>'lineTotal')::numeric
      );
    else
      insert into public.order_items (
        order_id, product_id, product_name, sku, image, size, color, quantity, unit_price, line_total
      ) values (
        v_created_order_id,
        v_item->>'productId',
        v_item->>'productName',
        v_item->>'sku',
        coalesce(v_item->>'image', ''),
        coalesce(v_item->>'size', 'Standard'),
        coalesce(v_item->>'color', 'Default'),
        (v_item->>'quantity')::integer,
        (v_item->>'unitPrice')::numeric,
        (v_item->>'lineTotal')::numeric
      );
    end if;
  end loop;

  return jsonb_build_object(
    'orderId', v_created_order_id,
    'orderNumber', p_order_number,
    'subtotal', v_subtotal,
    'shippingFee', v_shipping,
    'total', v_total,
    'deliveryZone', v_delivery_zone
  );
end;
$$;

revoke all on function public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
) from public;
grant execute on function public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
) to service_role;

-- ----------------------------------------------------------------------------
-- 4. ENABLE ROW LEVEL SECURITY (RLS) & CREATE STRICT SECURITY POLICIES
-- ----------------------------------------------------------------------------
alter table public.admin_users enable row level security;
alter table public.website_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where auth_user_id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

-- Clean up any permissive or starter policies before applying strict rules
do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('admin_users', 'website_settings', 'categories', 'products', 'orders', 'order_items')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- A. admin_users: no public browser/anon access
create policy "No public access to admin_users"
  on public.admin_users for all
  using (false) with check (false);

-- B. website_settings: public visitors can read; ONLY authorized admins can modify
create policy "Public read website_settings"
  on public.website_settings for select
  using (true);

create policy "Admins manage website_settings"
  on public.website_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- C. categories: public visitors can read; ONLY authorized admins can create/update/delete
create policy "Public read categories"
  on public.categories for select
  using (true);

create policy "Admins manage categories"
  on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

-- D. products: public visitors can read published products; ONLY authorized admins can create/update/delete
create policy "Public read published products"
  on public.products for select
  using (published = true or public.is_admin());

create policy "Admins manage products"
  on public.products for all
  using (public.is_admin()) with check (public.is_admin());

-- E. orders: customers can read ONLY their own orders (user_id = auth.uid()); admins manage all orders
create policy "Customers read own orders"
  on public.orders for select
  using ((auth.uid() is not null and user_id = auth.uid()) or public.is_admin());

create policy "Admins manage orders"
  on public.orders for all
  using (public.is_admin()) with check (public.is_admin());

-- F. order_items: customers can read items belonging to their own orders; admins manage all
create policy "Customers read own order_items"
  on public.order_items for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id::text = order_items.order_id::text
        and auth.uid() is not null
        and o.user_id = auth.uid()
    )
  );

create policy "Admins manage order_items"
  on public.order_items for all
  using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE BUCKET & STRICT UPLOAD POLICIES
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fashion-assets',
  'fashion-assets',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
set public = true, file_size_limit = 5242880;

drop policy if exists "Public read fashion assets" on storage.objects;
drop policy if exists "Admins upload fashion assets" on storage.objects;
drop policy if exists "Admins update fashion assets" on storage.objects;
drop policy if exists "Admins delete fashion assets" on storage.objects;

create policy "Public read fashion assets"
  on storage.objects for select
  using (bucket_id = 'fashion-assets');

create policy "Admins upload fashion assets"
  on storage.objects for insert
  with check (bucket_id = 'fashion-assets' and public.is_admin());

create policy "Admins update fashion assets"
  on storage.objects for update
  using (bucket_id = 'fashion-assets' and public.is_admin());

create policy "Admins delete fashion assets"
  on storage.objects for delete
  using (bucket_id = 'fashion-assets' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. SAFE INITIAL SEED (Compatible with bigint identity PKs on existing tables)
-- ----------------------------------------------------------------------------
insert into public.website_settings (
  id, shop_name, hero_image, hero_headline, hero_subtitle
) values (
  1,
  'FASHIONFLOW PRO',
  '/hero_fashion_atelier_1791716726410.jpg',
  'Architectural Silhouettes & Natural Fibers',
  'Curated wardrobe essentials crafted in small batches from Italian wool, Belgian flax linen, and traceable mulberry silk.'
) on conflict (id) do nothing;

insert into public.categories (name, slug, description, image, display_order, featured)
values
  ('Men''s Fashion', 'mens-fashion', 'Structured wool overcoats, tailored trousers, and refined everyday menswear.', '/product_mens_coat_1791716739580.jpg', 1, true),
  ('Women''s Fashion', 'womens-fashion', 'Fluid mulberry silk slips, tailored trousers, and contemporary silhouettes.', '/product_womens_dress_1791716750475.jpg', 2, true),
  ('T-Shirts', 't-shirts', 'Heavyweight 320gsm combed organic cotton t-shirts in earth-toned palettes.', '/product_tshirt_apparel_1791716763573.jpg', 3, true),
  ('Shirts', 'shirts', 'Breathable Belgian flax linen and structured poplin button-downs.', '/product_tshirt_apparel_1791716763573.jpg', 4, true),
  ('Pants', 'pants', 'Double-pleated architectural wool trousers and relaxed linen pants.', '/product_womens_dress_1791716750475.jpg', 5, false),
  ('Dresses', 'dresses', 'Bias-cut mulberry silk gowns and effortless day-to-evening dresses.', '/product_womens_dress_1791716750475.jpg', 6, true),
  ('Shoes', 'shoes', 'Handcrafted Italian calfskin Chelsea boots and minimalist leather loafers.', '/product_shoes_accessories_1791716776513.jpg', 7, false),
  ('Accessories', 'accessories', 'Minimalist bridle leather crossbody bags, belts, and small leather goods.', '/product_shoes_accessories_1791716776513.jpg', 8, true)
on conflict (slug) do nothing;

insert into public.products (
  name, sku, description, price, original_price, stock, images, category_ids, sizes, colors, featured, new_arrival, on_sale, published, is_demo
) values
  (
    'Milanese Tailored Wool Cashmere Overcoat', 'FFP-MC-101',
    'Crafted from 580gsm virgin melton wool with horn buttons, clean structured shoulder silhouette, and satin lining.',
    395.00, 480.00, 12,
    array['/product_mens_coat_1791716739580.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array(select id::text from public.categories where slug in ('mens-fashion')),
    array['S', 'M', 'L', 'XL'],
    '[{"name": "Midnight Navy", "hex": "#1E2530"}, {"name": "Charcoal Wool", "hex": "#2B2B2E"}]'::jsonb,
    true, true, true, true, true
  ),
  (
    'Ivory Mulberry Silk Bias Slip Dress', 'FFP-WD-102',
    'Pure 22-momme mulberry silk cut on the bias for effortless drape. Features adjustable rouleau straps and subtle flared hem.',
    320.00, null, 8,
    array['/product_womens_dress_1791716750475.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array(select id::text from public.categories where slug in ('womens-fashion', 'dresses')),
    array['XS', 'S', 'M', 'L'],
    '[{"name": "Alabaster Ivory", "hex": "#F6F3ED"}, {"name": "Noir Onyx", "hex": "#18181B"}]'::jsonb,
    true, true, false, true, true
  ),
  (
    '320gsm Organic Cotton Heavyweight Tee', 'FFP-TS-103',
    'Knit from GOTS-certified combed organic cotton with high-density rib collar, dropped shoulders, and architectural boxy drape.',
    75.00, 90.00, 35,
    array['/product_tshirt_apparel_1791716763573.jpg'],
    array(select id::text from public.categories where slug in ('mens-fashion', 'womens-fashion', 't-shirts')),
    array['XS', 'S', 'M', 'L', 'XL'],
    '[{"name": "Natural Bone", "hex": "#EAE6DE"}, {"name": "Sage Linen", "hex": "#879680"}, {"name": "Espresso", "hex": "#3B2B22"}]'::jsonb,
    true, false, true, true, true
  ),
  (
    'Belgian Washed Flax Linen Shirt', 'FFP-SH-104',
    'Enzyme-washed pure Belgian flax linen shirt with mother-of-pearl buttons, clean chest pocket, and relaxed spread collar.',
    140.00, null, 18,
    array['/product_tshirt_apparel_1791716763573.jpg', '/product_mens_coat_1791716739580.jpg'],
    array(select id::text from public.categories where slug in ('mens-fashion', 'shirts')),
    array['S', 'M', 'L', 'XL'],
    '[{"name": "Olive Sage", "hex": "#75856F"}, {"name": "Oatmeal", "hex": "#DDD6CA"}]'::jsonb,
    false, true, false, true, true
  ),
  (
    'Pleated Limestone Wide-Leg Trousers', 'FFP-PT-105',
    'High-waisted tailored trousers with forward double pleats, horn waist button closure, and comfortable wide-leg silhouette.',
    210.00, 250.00, 4,
    array['/product_womens_dress_1791716750475.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array(select id::text from public.categories where slug in ('womens-fashion', 'mens-fashion', 'pants')),
    array['XS', 'S', 'M', 'L', 'XL'],
    '[{"name": "Limestone Cream", "hex": "#EBE7DF"}, {"name": "Classic Black", "hex": "#1C1C1E"}]'::jsonb,
    true, false, true, true, true
  ),
  (
    'Tuscan Full-Grain Calfskin Chelsea Boots', 'FFP-SH-106',
    'Hand-welted in Italy from oiled French calfskin. Features stacked leather heel, tonal elastic side gussets, and cushioned insole.',
    380.00, null, 3,
    array['/product_shoes_accessories_1791716776513.jpg'],
    array(select id::text from public.categories where slug in ('mens-fashion', 'womens-fashion', 'shoes')),
    array['38', '39', '40', '41', '42', '43', '44'],
    '[{"name": "Burnished Walnut", "hex": "#4A2E1F"}, {"name": "Noir Calfskin", "hex": "#161616"}]'::jsonb,
    true, true, false, true, true
  ),
  (
    'Minimalist Boxy Leather Crossbody Bag', 'FFP-AC-107',
    'Constructed from structured vegetable-tanned bridle leather with brushed brass clasp closure and adjustable shoulder strap.',
    275.00, 320.00, 9,
    array['/product_shoes_accessories_1791716776513.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array(select id::text from public.categories where slug in ('womens-fashion', 'accessories')),
    array['One Size'],
    '[{"name": "Cognac Saddle", "hex": "#8C4F2B"}, {"name": "Obsidian Brass", "hex": "#1B1B1E"}]'::jsonb,
    true, false, true, true, true
  )
on conflict (sku) do nothing;
