-- ============================================================================
-- FASHIONFLOW PRO — MIGRATION 002: SECURITY HARDENING, DELIVERY ZONES & IMAGE PATHS
-- Safe to run on both fresh and existing Supabase databases.
-- Run this in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- ============================================================================

-- 1. Add configurable delivery fee columns to website_settings
alter table public.website_settings
  add column if not exists enable_delivery_fee boolean not null default true,
  add column if not exists delivery_fee_in_dhaka numeric(10,2) not null default 100.00,
  add column if not exists delivery_fee_out_of_dhaka numeric(10,2) not null default 120.00,
  add column if not exists delivery_in_dhaka_label text not null default 'In Dhaka',
  add column if not exists delivery_out_of_dhaka_label text not null default 'Out of Dhaka';

-- 2. Add delivery_zone tracking to orders
alter table public.orders
  add column if not exists delivery_zone text;

-- 3. Migrate legacy dev-only /src/assets/images/ paths to production public root / paths
update public.website_settings
set
  hero_image = regexp_replace(hero_image, '^/src/assets/images/', '/'),
  hero_images = array(
    select regexp_replace(elem, '^/src/assets/images/', '/')
    from unnest(hero_images) as elem
  )
where hero_image like '/src/assets/images/%'
   or exists (select 1 from unnest(hero_images) as elem where elem like '/src/assets/images/%');

update public.categories
set image = regexp_replace(image, '^/src/assets/images/', '/')
where image like '/src/assets/images/%';

update public.products
set images = array(
  select regexp_replace(elem, '^/src/assets/images/', '/')
  from unnest(images) as elem
)
where exists (select 1 from unnest(images) as elem where elem like '/src/assets/images/%');

-- 4. Fix and upgrade create_verified_order RPC with Dhaka/Out-of-Dhaka fee calculation
--    and proper idempotency return values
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
begin
  -- Idempotency check: return the already-created order if key exists
  if p_idempotency_key is not null then
    select id, order_number, subtotal, shipping_fee, total
      into v_existing
    from public.orders
    where idempotency_key = p_idempotency_key
    limit 1;

    if found then
      return jsonb_build_object(
        'orderId', v_existing.id,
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
    where id = (v_item->>'productId') and published = true
    for update;

    if not found then
      raise exception 'Product % is unavailable or discontinued.', (v_item->>'productId');
    end if;

    if v_product.stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, requested: %.', v_product.name, v_product.stock, v_qty;
    end if;

    update public.products
    set stock = stock - v_qty, updated_at = now()
    where id = v_product.id;

    v_line_total := (v_product.price * v_qty);
    v_subtotal := v_subtotal + v_line_total;

    v_verified_items := v_verified_items || jsonb_build_object(
      'productId', v_product.id,
      'productName', v_product.name,
      'sku', v_product.sku,
      'image', regexp_replace(coalesce(v_product.images[1], ''), '^/src/assets/images/', '/'),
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

  return jsonb_build_object(
    'orderId', p_order_id,
    'orderNumber', p_order_number,
    'subtotal', v_subtotal,
    'shippingFee', v_shipping,
    'total', v_total,
    'deliveryZone', v_delivery_zone
  );
end;
$$;

-- Restrict RPC execution strictly to authenticated/service roles (backend calls with service_role)
revoke all on function public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
) from public;
grant execute on function public.create_verified_order(
  text, text, text, text, text, text, text, text, text, text, text, jsonb, text
) to service_role;

-- 5. TIGHTEN ROW LEVEL SECURITY (Remove wide-open anonymous read/write rules)
drop policy if exists "Admins manage settings" on public.website_settings;
drop policy if exists "Admins manage categories" on public.categories;
drop policy if exists "Admins manage products" on public.products;
drop policy if exists "Admins manage orders" on public.orders;
drop policy if exists "Admins manage order items" on public.order_items;
drop policy if exists "Public view order by number" on public.orders;
drop policy if exists "Allow upload to fashion assets" on storage.objects;
drop policy if exists "Allow update fashion assets" on storage.objects;
drop policy if exists "Allow delete fashion assets" on storage.objects;

-- Ensure admin_users is completely inaccessible to public anon/authenticated browser keys
drop policy if exists "No public access to admin_users" on public.admin_users;
create policy "No public access to admin_users"
  on public.admin_users for all
  using (false) with check (false);

-- Public catalog & settings remain readable by storefront visitors; all mutations go through server/Worker using service_role
create policy "Admins manage settings"
  on public.website_settings for all
  using (public.is_admin()) with check (public.is_admin());

create policy "Admins manage categories"
  on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

create policy "Admins manage products"
  on public.products for all
  using (public.is_admin()) with check (public.is_admin());

-- Customer PII protection: no direct browser anon SELECT on orders or order_items
create policy "Admins manage orders"
  on public.orders for all
  using (public.is_admin()) with check (public.is_admin());

create policy "Admins manage order items"
  on public.order_items for all
  using (public.is_admin()) with check (public.is_admin());

-- Storage: public read for fashion-assets; writes only via authenticated admin or server service_role
create policy "Admins upload fashion assets"
  on storage.objects for insert
  with check (bucket_id = 'fashion-assets' and public.is_admin());

create policy "Admins update fashion assets"
  on storage.objects for update
  using (bucket_id = 'fashion-assets' and public.is_admin());

create policy "Admins delete fashion assets"
  on storage.objects for delete
  using (bucket_id = 'fashion-assets' and public.is_admin());
