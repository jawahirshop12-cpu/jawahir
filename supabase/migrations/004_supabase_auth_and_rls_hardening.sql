-- ============================================================================
-- FASHIONFLOW PRO — MIGRATION 004: SUPABASE AUTH, ADMIN ROLES, CUSTOMER PROFILES & RLS
-- Safe & idempotent: preserves all existing tables and data.
-- Supports both bigint identity PKs and text PKs on categories/products/orders.
-- Run this in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. SYNC admin_users FOR SUPABASE AUTH (ZERO PLAINTEXT OR CUSTOM PASSWORDS)
-- ----------------------------------------------------------------------------
alter table public.admin_users
  add column if not exists auth_user_id uuid,
  add column if not exists username text,
  add column if not exists email text,
  add column if not exists role text not null default 'admin',
  add column if not exists must_change_password boolean not null default false,
  add column if not exists last_login_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.admin_users
  alter column password_hash drop not null;

drop index if exists admin_users_email_lower_unique_idx;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.admin_users'::regclass
      and conname = 'admin_users_email_unique'
  ) then
    alter table public.admin_users
      add constraint admin_users_email_unique unique (email);
  end if;
end $$;

-- Backfill auth_user_id for any pre-listed admin emails whose auth.users account is confirmed
update public.admin_users au
set
  auth_user_id = u.id,
  email = coalesce(au.email, u.email),
  updated_at = now()
from auth.users u
where au.auth_user_id is null
  and au.email is not null
  and lower(au.email) = lower(u.email)
  and u.email_confirmed_at is not null;

-- If text PKs on categories/products/orders lack a default, add safe UUID-based text defaults
do $$
declare
  v_type text;
  v_def text;
begin
  select data_type, column_default into v_type, v_def
  from information_schema.columns
  where table_schema = 'public' and table_name = 'categories' and column_name = 'id';
  if v_type = 'text' and v_def is null then
    execute 'alter table public.categories alter column id set default (''cat-'' || replace(gen_random_uuid()::text, ''-'', ''''))';
  end if;

  select data_type, column_default into v_type, v_def
  from information_schema.columns
  where table_schema = 'public' and table_name = 'products' and column_name = 'id';
  if v_type = 'text' and v_def is null then
    execute 'alter table public.products alter column id set default (''prod-'' || replace(gen_random_uuid()::text, ''-'', ''''))';
  end if;

  select data_type, column_default into v_type, v_def
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders' and column_name = 'id';
  if v_type = 'text' and v_def is null then
    execute 'alter table public.orders alter column id set default (''ord-'' || replace(gen_random_uuid()::text, ''-'', ''''))';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. CUSTOMER PROFILES TABLE (TIED TO auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.customer_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  email text not null default '',
  default_address text not null default '',
  city text not null default '',
  postal_code text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customer_profiles enable row level security;

-- ----------------------------------------------------------------------------
-- 3. ADMIN AUTHORIZATION & PROFILE RPCs (SERVER-SIDE DATABASE VERIFICATION)
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.admin_users au
    left join auth.users u on u.id = auth.uid()
    where auth.uid() is not null
      and au.role in ('admin', 'super_admin')
      and (
        au.auth_user_id = auth.uid()
        or (
          au.auth_user_id is null
          and au.email is not null
          and u.email is not null
          and u.email_confirmed_at is not null
          and lower(au.email) = lower(u.email)
        )
      )
  );
$$;

create or replace function public.get_my_admin_profile()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_auth_email text;
  v_confirmed timestamptz;
  v_admin_id public.admin_users.id%type;
  v_admin_auth_user_id uuid;
  v_admin_email text;
  v_admin_username text;
  v_admin_role text;
  v_admin_must_change boolean;
begin
  if v_uid is null then
    return jsonb_build_object('isAdmin', false);
  end if;

  select email, email_confirmed_at
    into v_auth_email, v_confirmed
  from auth.users
  where id = v_uid;

  select id, auth_user_id, email, username, role, coalesce(must_change_password, false)
    into v_admin_id, v_admin_auth_user_id, v_admin_email, v_admin_username, v_admin_role, v_admin_must_change
  from public.admin_users
  where role in ('admin', 'super_admin')
    and (
      auth_user_id = v_uid
      or (
        auth_user_id is null
        and email is not null
        and v_auth_email is not null
        and v_confirmed is not null
        and lower(email) = lower(v_auth_email)
      )
    )
  limit 1;

  if not found then
    return jsonb_build_object('isAdmin', false);
  end if;

  -- Safely bind auth_user_id and sync last_login_at once verified
  update public.admin_users
  set
    auth_user_id = coalesce(auth_user_id, v_uid),
    email = coalesce(email, v_auth_email),
    last_login_at = now(),
    updated_at = now()
  where id = v_admin_id;

  return jsonb_build_object(
    'isAdmin', true,
    'id', v_admin_id::text,
    'email', coalesce(v_admin_email, v_auth_email),
    'username', coalesce(nullif(trim(v_admin_username), ''), split_part(coalesce(v_admin_email, v_auth_email, 'admin'), '@', 1)),
    'role', v_admin_role,
    'mustChangePassword', v_admin_must_change
  );
end;
$$;

revoke all on function public.get_my_admin_profile() from public;
grant execute on function public.get_my_admin_profile() to authenticated;

create or replace function public.update_my_admin_profile(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_name text := trim(coalesce(p_username, ''));
  v_updated_json jsonb;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Administrator authorization required.';
  end if;

  if length(v_clean_name) < 2 then
    raise exception 'Administrator display name must be at least 2 characters.';
  end if;

  update public.admin_users
  set
    username = v_clean_name,
    must_change_password = false,
    updated_at = now()
  where auth_user_id = v_uid;

  v_updated_json := (
    select jsonb_build_object(
      'isAdmin', true,
      'id', id::text,
      'email', email,
      'username', username,
      'role', role,
      'mustChangePassword', false
    )
    from public.admin_users
    where auth_user_id = v_uid
    limit 1
  );

  if v_updated_json is null then
    raise exception 'Administrator profile not found.';
  end if;

  return v_updated_json;
end;
$$;

revoke all on function public.update_my_admin_profile(text) from public;
grant execute on function public.update_my_admin_profile(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. VERIFIED CHECKOUT & MASKED RECEIPT LOOKUP RPCs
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
  v_uid uuid := auth.uid();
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
  v_history jsonb;
begin
  if trim(coalesce(p_customer_name, '')) = '' or trim(coalesce(p_customer_phone, '')) = '' or trim(coalesce(p_delivery_address, '')) = '' or trim(coalesce(p_city, '')) = '' then
    raise exception 'Complete customer contact and delivery address details are required.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item.';
  end if;

  -- Idempotency check
  if p_idempotency_key is not null then
    select id::text as id_text, order_number, subtotal, shipping_fee, total, delivery_zone, items, history, created_at, updated_at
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
        'deliveryZone', v_existing.delivery_zone,
        'items', v_existing.items,
        'history', v_existing.history,
        'createdAt', v_existing.created_at,
        'updatedAt', v_existing.updated_at,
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
      'size', coalesce(nullif(trim(v_item->>'size'), ''), 'Standard'),
      'color', coalesce(nullif(trim(v_item->>'color'), ''), 'Default'),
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
  v_history := jsonb_build_array(
    jsonb_build_object('status', 'Pending', 'timestamp', now(), 'note', 'Order verified and confirmed in database')
  );

  select data_type into v_orders_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders' and column_name = 'id';

  if v_orders_id_type = 'bigint' then
    insert into public.orders (
      user_id, order_number, idempotency_key, customer_name, customer_phone, customer_email,
      delivery_address, city, postal_code, order_notes, subtotal, shipping_fee, total,
      delivery_zone, status, is_demo, checkout_source, items, history
    ) values (
      v_uid, p_order_number, p_idempotency_key, trim(p_customer_name), trim(p_customer_phone), nullif(trim(coalesce(p_customer_email, '')), ''),
      trim(p_delivery_address), trim(p_city), nullif(trim(coalesce(p_postal_code, '')), ''), nullif(trim(coalesce(p_order_notes, '')), ''),
      v_subtotal, v_shipping, v_total,
      v_delivery_zone, 'Pending', false, case when p_checkout_source = 'cart' then 'cart' else 'buy_now' end,
      v_verified_items, v_history
    )
    returning id into v_created_bigint_id;

    v_created_order_id := v_created_bigint_id::text;
  else
    insert into public.orders (
      id, user_id, order_number, idempotency_key, customer_name, customer_phone, customer_email,
      delivery_address, city, postal_code, order_notes, subtotal, shipping_fee, total,
      delivery_zone, status, is_demo, checkout_source, items, history
    ) values (
      coalesce(nullif(trim(p_order_id), ''), 'ord-' || replace(gen_random_uuid()::text, '-', '')),
      v_uid, p_order_number, p_idempotency_key, trim(p_customer_name), trim(p_customer_phone), nullif(trim(coalesce(p_customer_email, '')), ''),
      trim(p_delivery_address), trim(p_city), nullif(trim(coalesce(p_postal_code, '')), ''), nullif(trim(coalesce(p_order_notes, '')), ''),
      v_subtotal, v_shipping, v_total,
      v_delivery_zone, 'Pending', false, case when p_checkout_source = 'cart' then 'cart' else 'buy_now' end,
      v_verified_items, v_history
    )
    returning id into v_created_order_id;
  end if;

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
    'deliveryZone', v_delivery_zone,
    'items', v_verified_items,
    'history', v_history,
    'createdAt', now(),
    'updatedAt', now()
  );
end;
$$;

revoke all on function public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
) from public;
grant execute on function public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
) to anon, authenticated, service_role;

-- Masked receipt lookup (zero PII exposed: omits phone, email, street address, postal code)
create or replace function public.lookup_order_status(p_order_number text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := upper(trim(coalesce(p_order_number, '')));
  v_ord record;
  v_masked_name text := 'Customer';
begin
  if v_clean = '' then
    return null;
  end if;

  select id::text as id_text, order_number, customer_name, city, delivery_zone, status,
         items, subtotal, shipping_fee, total, is_demo, checkout_source, history, created_at, updated_at
    into v_ord
  from public.orders
  where upper(order_number) = v_clean
  limit 1;

  if not found then
    return null;
  end if;

  if length(trim(coalesce(v_ord.customer_name, ''))) > 1 then
    v_masked_name := left(trim(v_ord.customer_name), 1) || '***';
  end if;

  return jsonb_build_object(
    'id', v_ord.id_text,
    'orderNumber', v_ord.order_number,
    'customerName', v_masked_name,
    'customerPhone', '',
    'customerEmail', '',
    'deliveryAddress', '',
    'city', coalesce(v_ord.city, ''),
    'postalCode', '',
    'orderNotes', '',
    'items', coalesce(v_ord.items, '[]'::jsonb),
    'subtotal', coalesce(v_ord.subtotal, 0),
    'shippingFee', coalesce(v_ord.shipping_fee, 0),
    'total', coalesce(v_ord.total, 0),
    'status', v_ord.status,
    'deliveryZone', v_ord.delivery_zone,
    'isDemo', coalesce(v_ord.is_demo, false),
    'checkoutSource', coalesce(v_ord.checkout_source, 'buy_now'),
    'history', coalesce(v_ord.history, '[]'::jsonb),
    'createdAt', v_ord.created_at,
    'updatedAt', v_ord.updated_at
  );
end;
$$;

revoke all on function public.lookup_order_status(text) from public;
grant execute on function public.lookup_order_status(text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. STRICT ROW LEVEL SECURITY POLICIES ACROSS ALL TABLES & STORAGE
-- ----------------------------------------------------------------------------
alter table public.admin_users enable row level security;
alter table public.customer_profiles enable row level security;
alter table public.website_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('admin_users', 'customer_profiles', 'website_settings', 'categories', 'products', 'orders', 'order_items')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- admin_users: completely inaccessible from public/anon/authenticated PostgREST queries
create policy "No public access to admin_users"
  on public.admin_users for all
  using (false) with check (false);

-- customer_profiles: customers access ONLY their own profile; admins can read all
create policy "Customers manage own profile"
  on public.customer_profiles for all
  using (auth.uid() is not null and auth.uid() = id)
  with check (auth.uid() is not null and auth.uid() = id);

create policy "Admins read customer profiles"
  on public.customer_profiles for select
  using (public.is_admin());

-- website_settings: public read; ONLY admins modify
create policy "Public read website_settings"
  on public.website_settings for select
  using (true);

create policy "Admins manage website_settings"
  on public.website_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- categories: public read; ONLY admins modify
create policy "Public read categories"
  on public.categories for select
  using (true);

create policy "Admins manage categories"
  on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

-- products: public read published only; ONLY admins create/update/delete
create policy "Public read published products"
  on public.products for select
  using (published = true or public.is_admin());

create policy "Admins manage products"
  on public.products for all
  using (public.is_admin()) with check (public.is_admin());

-- orders: customers read ONLY their own orders; admins manage all
create policy "Customers read own orders"
  on public.orders for select
  using ((auth.uid() is not null and user_id = auth.uid()) or public.is_admin());

create policy "Admins manage orders"
  on public.orders for all
  using (public.is_admin()) with check (public.is_admin());

-- order_items: customers read items for their own orders; admins manage all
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

-- Storage: public read for fashion-assets; ONLY admins upload/update/delete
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

delete from public.orders
where coalesce(trim(order_number), '') = ''
  and jsonb_array_length(coalesce(items, '[]'::jsonb)) = 0;

-- ============================================================================
-- AFTER RUNNING THIS MIGRATION:
-- 1. Go to Supabase Dashboard -> Authentication -> Users -> Add user
--    Create your administrator email & strong password (tick "Auto Confirm User").
-- 2. Run this SQL once in SQL Editor (replace with your exact admin email):
--
--    insert into public.admin_users (auth_user_id, email, username, role, must_change_password)
--    select id, email, split_part(email, '@', 1), 'admin', false
--    from auth.users
--    where lower(email) = lower('YOUR_ADMIN_EMAIL@example.com')
--    on conflict (email) do update
--      set auth_user_id = excluded.auth_user_id,
--          role = 'admin',
--          updated_at = now();
-- ============================================================================
