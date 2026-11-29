-- ============================================================================
-- FASHIONFLOW PRO — COMPLETE SUPABASE DATABASE MIGRATION & RLS
-- Run this in your Supabase project's SQL Editor (Dashboard -> SQL Editor)
-- ============================================================================

-- 0. Enable pgcrypto for UUID generation
create extension if not exists "pgcrypto";

-- 1. ADMIN USERS TABLE
create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  username text unique not null,
  password_hash text not null,
  role text not null default 'admin' check (role in ('admin', 'super_admin')),
  must_change_password boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. WEBSITE SETTINGS TABLE
create table if not exists public.website_settings (
  id integer primary key default 1 check (id = 1),
  shop_name text not null default 'FashionFlow Pro',
  logo_url text not null default '',
  announcement_text text not null default 'Complimentary Express Delivery on Orders Over $250 · Autumn/Winter Collection Live',
  hero_image text not null,
  hero_images text[] not null default '{}',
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
  editorial_text text not null default 'We reject disposable seasonal cycles in favor of enduring proportions. Each garment is finished with precision to ensure lasting structure and timeless elegance.',
  contact_phone text not null default '+1 (212) 555-0194',
  contact_email text not null default 'concierge@fashionflowpro.com',
  contact_address text not null default '482 Mercer Street, SoHo, New York, NY 10013',
  instagram_url text not null default 'https://instagram.com',
  facebook_url text not null default 'https://facebook.com',
  pinterest_url text not null default 'https://pinterest.com',
  footer_text text not null default '© 2026 FashionFlow Pro. All rights reserved. Designed with quiet architectural permanence.',
  shipping_fee numeric(10,2) not null default 100.00 check (shipping_fee >= 0),
  free_shipping_threshold numeric(10,2) not null default 0.00 check (free_shipping_threshold >= 0),
  enable_delivery_fee boolean not null default true,
  delivery_fee_in_dhaka numeric(10,2) not null default 100.00 check (delivery_fee_in_dhaka >= 0),
  delivery_fee_out_of_dhaka numeric(10,2) not null default 120.00 check (delivery_fee_out_of_dhaka >= 0),
  delivery_in_dhaka_label text not null default 'In Dhaka',
  delivery_out_of_dhaka_label text not null default 'Out of Dhaka',
  delivery_info text not null default 'Orders dispatch within 24 hours in protective climate-neutral packaging. Insured express delivery arrives in 2–4 business days.',
  return_policy text not null default 'Complimentary returns and size exchanges within 30 days of delivery on unworn garments with original security tags attached.',
  currency_symbol text not null default '$',
  updated_at timestamptz not null default now()
);

-- 3. CATEGORIES TABLE
create table if not exists public.categories (
  id text primary key,
  name text not null,
  slug text unique not null,
  description text not null default '',
  image text not null default '',
  display_order integer not null default 0,
  featured boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. PRODUCTS TABLE
create table if not exists public.products (
  id text primary key,
  name text not null,
  sku text unique not null,
  description text not null default '',
  price numeric(10,2) not null check (price >= 0),
  original_price numeric(10,2) check (original_price is null or original_price >= price),
  stock integer not null default 0 check (stock >= 0),
  images text[] not null default '{}',
  category_ids text[] not null default '{}',
  sizes text[] not null default '{}',
  colors jsonb not null default '[]'::jsonb,
  featured boolean not null default false,
  new_arrival boolean not null default false,
  on_sale boolean not null default false,
  published boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. ORDERS TABLE
create table if not exists public.orders (
  id text primary key,
  order_number text unique not null,
  idempotency_key text unique,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  delivery_address text not null,
  city text not null,
  postal_code text,
  order_notes text,
  subtotal numeric(10,2) not null check (subtotal >= 0),
  shipping_fee numeric(10,2) not null check (shipping_fee >= 0),
  total numeric(10,2) not null check (total >= 0),
  delivery_zone text,
  status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled')),
  is_demo boolean not null default false,
  checkout_source text not null default 'buy_now' check (checkout_source in ('buy_now', 'cart')),
  items jsonb not null default '[]'::jsonb,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. ORDER ITEMS TABLE (Normalized relational representation)
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  product_id text not null,
  product_name text not null,
  sku text not null,
  image text not null,
  size text not null,
  color text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  line_total numeric(10,2) not null check (line_total >= 0)
);

-- ============================================================================
-- 7. ATOMIC ORDER CREATION & STOCK DEDUCTION TRANSACTION FUNCTION
-- Validates real prices and inventory against database, locks rows FOR UPDATE,
-- decrements inventory atomically, and writes the verified order.
-- ============================================================================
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
  p_items jsonb
) returns jsonb
language plpgsql
security definer
as $$
declare
  v_item jsonb;
  v_product record;
  v_settings record;
  v_subtotal numeric(10,2) := 0;
  v_shipping numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_qty integer;
  v_line_total numeric(10,2);
  v_verified_items jsonb := '[]'::jsonb;
begin
  -- Idempotency check: prevent duplicate submissions
  if p_idempotency_key is not null and exists (
    select 1 from public.orders where idempotency_key = p_idempotency_key
  ) then
    select * into v_product from public.orders where idempotency_key = p_idempotency_key limit 1;
    return jsonb_build_object(
      'orderId', p_order_id,
      'orderNumber', p_order_number,
      'duplicatePrevented', true
    );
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

    -- Decrement inventory atomically
    update public.products
    set stock = stock - v_qty, updated_at = now()
    where id = v_product.id;

    v_line_total := (v_product.price * v_qty);
    v_subtotal := v_subtotal + v_line_total;

    v_verified_items := v_verified_items || jsonb_build_object(
      'productId', v_product.id,
      'productName', v_product.name,
      'sku', v_product.sku,
      'image', coalesce(v_product.images[1], ''),
      'size', coalesce(v_item->>'size', 'Standard'),
      'color', coalesce(v_item->>'color', 'Default'),
      'quantity', v_qty,
      'unitPrice', v_product.price,
      'lineTotal', v_line_total
    );
  end loop;

  if v_subtotal >= coalesce(v_settings.free_shipping_threshold, 250.00) then
    v_shipping := 0;
  else
    v_shipping := coalesce(v_settings.shipping_fee, 15.00);
  end if;

  v_total := v_subtotal + v_shipping;

  insert into public.orders (
    id, order_number, idempotency_key, customer_name, customer_phone, customer_email,
    delivery_address, city, postal_code, order_notes, subtotal, shipping_fee, total,
    status, is_demo, checkout_source, items, history
  ) values (
    p_order_id, p_order_number, p_idempotency_key, p_customer_name, p_customer_phone, p_customer_email,
    p_delivery_address, p_city, p_postal_code, p_order_notes, v_subtotal, v_shipping, v_total,
    'Pending', false, p_checkout_source, v_verified_items,
    jsonb_build_array(jsonb_build_object('status', 'Pending', 'timestamp', now(), 'note', 'Order verified and confirmed in database'))
  );

  return jsonb_build_object(
    'orderId', p_order_id,
    'orderNumber', p_order_number,
    'subtotal', v_subtotal,
    'shippingFee', v_shipping,
    'total', v_total
  );
end;
$$;

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
alter table public.admin_users enable row level security;
alter table public.website_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Function to verify administrator credentials
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.admin_users
    where auth_user_id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

-- Public can read published products, categories, and settings
create policy "Public read website_settings" on public.website_settings for select using (true);
create policy "Public read categories" on public.categories for select using (true);
create policy "Public read published products" on public.products for select using (published = true or public.is_admin());

-- No public access to admin_users or customer order PII
create policy "No public access to admin_users" on public.admin_users for all using (false) with check (false);

-- Admins full access (backend also uses service_role key)
create policy "Admins manage settings" on public.website_settings for all using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage categories" on public.categories for all using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage products" on public.products for all using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage orders" on public.orders for all using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage order items" on public.order_items for all using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- 9. SUPABASE STORAGE BUCKET: fashion-assets
-- ============================================================================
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

-- Public read access for images; mutations restricted to admins / service_role
create policy "Public read fashion assets" on storage.objects for select using (bucket_id = 'fashion-assets');
create policy "Admins upload fashion assets" on storage.objects for insert with check (bucket_id = 'fashion-assets' and public.is_admin());
create policy "Admins update fashion assets" on storage.objects for update using (bucket_id = 'fashion-assets' and public.is_admin());
create policy "Admins delete fashion assets" on storage.objects for delete using (bucket_id = 'fashion-assets' and public.is_admin());

-- ============================================================================
-- 10. INITIAL SEED DATA (Safe insertion with ON CONFLICT DO NOTHING)
-- ============================================================================
insert into public.website_settings (
  id, shop_name, announcement_text, hero_image, hero_headline, hero_subtitle
) values (
  1,
  'FashionFlow Pro',
  'Complimentary Express Delivery on Orders Over $250 · Autumn/Winter Collection Live',
  '/hero_fashion_atelier_1791716726410.jpg',
  'Architectural Silhouettes & Natural Fibers',
  'Curated wardrobe essentials crafted in small batches from Italian wool, Belgian flax linen, and traceable mulberry silk.'
) on conflict (id) do nothing;

insert into public.categories (id, name, slug, description, image, display_order, featured)
values
  ('cat-mens', 'Men''s Fashion', 'mens-fashion', 'Structured wool overcoats, tailored trousers, and refined everyday menswear.', '/product_mens_coat_1791716739580.jpg', 1, true),
  ('cat-womens', 'Women''s Fashion', 'womens-fashion', 'Fluid mulberry silk slips, tailored trousers, and contemporary silhouettes.', '/product_womens_dress_1791716750475.jpg', 2, true),
  ('cat-tshirts', 'T-Shirts', 't-shirts', 'Heavyweight 320gsm combed organic cotton t-shirts in earth-toned palettes.', '/product_tshirt_apparel_1791716763573.jpg', 3, true),
  ('cat-shirts', 'Shirts', 'shirts', 'Breathable Belgian flax linen and structured poplin button-downs.', '/product_tshirt_apparel_1791716763573.jpg', 4, true),
  ('cat-pants', 'Pants', 'pants', 'Double-pleated architectural wool trousers and relaxed linen pants.', '/product_womens_dress_1791716750475.jpg', 5, false),
  ('cat-dresses', 'Dresses', 'dresses', 'Bias-cut mulberry silk gowns and effortless day-to-evening dresses.', '/product_womens_dress_1791716750475.jpg', 6, true),
  ('cat-shoes', 'Shoes', 'shoes', 'Handcrafted Italian calfskin Chelsea boots and minimalist leather loafers.', '/product_shoes_accessories_1791716776513.jpg', 7, false),
  ('cat-accessories', 'Accessories', 'accessories', 'Minimalist bridle leather crossbody bags, belts, and small leather goods.', '/product_shoes_accessories_1791716776513.jpg', 8, true)
on conflict (id) do nothing;

insert into public.products (
  id, name, sku, description, price, original_price, stock, images, category_ids, sizes, colors, featured, new_arrival, on_sale, published, is_demo
) values
  (
    'prod-101', 'Milanese Tailored Wool Cashmere Overcoat', 'FFP-MC-101',
    'Crafted from 580gsm virgin melton wool with horn buttons, clean structured shoulder silhouette, and satin lining.',
    395.00, 480.00, 12,
    array['/product_mens_coat_1791716739580.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array['cat-mens'], array['S', 'M', 'L', 'XL'],
    '[{"name": "Midnight Navy", "hex": "#1E2530"}, {"name": "Charcoal Wool", "hex": "#2B2B2E"}]'::jsonb,
    true, true, true, true, true
  ),
  (
    'prod-102', 'Ivory Mulberry Silk Bias Slip Dress', 'FFP-WD-102',
    'Pure 22-momme mulberry silk cut on the bias for effortless drape. Features adjustable rouleau straps and subtle flared hem.',
    320.00, null, 8,
    array['/product_womens_dress_1791716750475.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array['cat-womens', 'cat-dresses'], array['XS', 'S', 'M', 'L'],
    '[{"name": "Alabaster Ivory", "hex": "#F6F3ED"}, {"name": "Noir Onyx", "hex": "#18181B"}]'::jsonb,
    true, true, false, true, true
  ),
  (
    'prod-103', '320gsm Organic Cotton Heavyweight Tee', 'FFP-TS-103',
    'Knit from GOTS-certified combed organic cotton with high-density rib collar, dropped shoulders, and architectural boxy drape.',
    75.00, 90.00, 35,
    array['/product_tshirt_apparel_1791716763573.jpg'],
    array['cat-mens', 'cat-womens', 'cat-tshirts'], array['XS', 'S', 'M', 'L', 'XL'],
    '[{"name": "Natural Bone", "hex": "#EAE6DE"}, {"name": "Sage Linen", "hex": "#879680"}, {"name": "Espresso", "hex": "#3B2B22"}]'::jsonb,
    true, false, true, true, true
  ),
  (
    'prod-104', 'Belgian Washed Flax Linen Shirt', 'FFP-SH-104',
    'Enzyme-washed pure Belgian flax linen shirt with mother-of-pearl buttons, clean chest pocket, and relaxed spread collar.',
    140.00, null, 18,
    array['/product_tshirt_apparel_1791716763573.jpg', '/product_mens_coat_1791716739580.jpg'],
    array['cat-mens', 'cat-shirts'], array['S', 'M', 'L', 'XL'],
    '[{"name": "Olive Sage", "hex": "#75856F"}, {"name": "Oatmeal", "hex": "#DDD6CA"}]'::jsonb,
    false, true, false, true, true
  ),
  (
    'prod-105', 'Pleated Limestone Wide-Leg Trousers', 'FFP-PT-105',
    'High-waisted tailored trousers with forward double pleats, horn waist button closure, and comfortable wide-leg silhouette.',
    210.00, 250.00, 4,
    array['/product_womens_dress_1791716750475.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array['cat-womens', 'cat-mens', 'cat-pants'], array['XS', 'S', 'M', 'L', 'XL'],
    '[{"name": "Limestone Cream", "hex": "#EBE7DF"}, {"name": "Classic Black", "hex": "#1C1C1E"}]'::jsonb,
    true, false, true, true, true
  ),
  (
    'prod-106', 'Tuscan Full-Grain Calfskin Chelsea Boots', 'FFP-SH-106',
    'Hand-welted in Italy from oiled French calfskin. Features stacked leather heel, tonal elastic side gussets, and cushioned insole.',
    380.00, null, 3,
    array['/product_shoes_accessories_1791716776513.jpg'],
    array['cat-mens', 'cat-womens', 'cat-shoes'], array['38', '39', '40', '41', '42', '43', '44'],
    '[{"name": "Burnished Walnut", "hex": "#4A2E1F"}, {"name": "Noir Calfskin", "hex": "#161616"}]'::jsonb,
    true, true, false, true, true
  ),
  (
    'prod-107', 'Minimalist Boxy Leather Crossbody Bag', 'FFP-AC-107',
    'Constructed from structured vegetable-tanned bridle leather with brushed brass clasp closure and adjustable shoulder strap.',
    275.00, 320.00, 9,
    array['/product_shoes_accessories_1791716776513.jpg', '/hero_fashion_atelier_1791716726410.jpg'],
    array['cat-womens', 'cat-accessories'], array['One Size'],
    '[{"name": "Cognac Saddle", "hex": "#8C4F2B"}, {"name": "Obsidian Brass", "hex": "#1B1B1E"}]'::jsonb,
    true, false, true, true, true
  )
on conflict (id) do nothing;
