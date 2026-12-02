-- ============================================================================
-- FASHIONFLOW PRO — MIGRATION 007: TOKEN-VERIFIED ADMIN ORDERS & CATALOG RPCs
-- Reliable Admin Console order loading, status updates, product/category writes,
-- and hardened checkout order creation without depending on custom x-admin-session
-- headers passing through PostgREST into RLS policies.
--
-- Run this ENTIRE file in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. INTERNAL TOKEN VERIFICATION HELPER
-- ----------------------------------------------------------------------------
create or replace function public._verify_admin_token(p_token text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token_hash text;
  v_valid boolean := false;
begin
  if p_token is null or trim(p_token) = '' then
    return 'UNAUTHORIZED';
  end if;

  v_token_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

  select exists (
    select 1
    from public.admin_sessions s
    join public.admin_users au on au.id = s.admin_user_id
    where s.token_hash = v_token_hash
      and s.expires_at > now()
      and au.role in ('admin', 'super_admin')
  ) into v_valid;

  if not v_valid then
    return 'SESSION_EXPIRED';
  end if;

  return 'OK';
end;
$$;

revoke all on function public._verify_admin_token(text) from public;

-- ----------------------------------------------------------------------------
-- 2. ADMIN DASHBOARD LOAD RPC (Orders, Products, Categories, Settings)
-- ----------------------------------------------------------------------------
create or replace function public.admin_get_dashboard_with_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_settings jsonb;
  v_categories jsonb;
  v_products jsonb;
  v_orders jsonb;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', case
        when v_auth = 'UNAUTHORIZED' then 'Administrator sign-in required. Please sign in again.'
        else 'Your administrator session expired or is invalid. Please sign in again.'
      end
    );
  end if;

  select to_jsonb(w)
    into v_settings
  from public.website_settings w
  where w.id = 1
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.display_order asc), '[]'::jsonb)
    into v_categories
  from public.categories c;

  select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at desc), '[]'::jsonb)
    into v_products
  from public.products p;

  select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at desc), '[]'::jsonb)
    into v_orders
  from public.orders o;

  return jsonb_build_object(
    'success', true,
    'settings', v_settings,
    'categories', v_categories,
    'products', v_products,
    'orders', v_orders
  );
end;
$$;

revoke all on function public.admin_get_dashboard_with_token(text) from public;
grant execute on function public.admin_get_dashboard_with_token(text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. ADMIN ORDER STATUS UPDATE & DEMO ORDER CLEANUP RPCs
-- ----------------------------------------------------------------------------
create or replace function public.admin_update_order_status_with_token(
  p_token text,
  p_order_id text,
  p_status text,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_order record;
  v_note text;
  v_next_history jsonb;
  v_updated_order jsonb;
  v_item jsonb;
  v_qty integer;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  if p_status not in ('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled') then
    return jsonb_build_object('success', false, 'code', 'INVALID_STATUS', 'error', 'Invalid order status.');
  end if;

  select *
    into v_order
  from public.orders
  where id::text = trim(coalesce(p_order_id, ''))
  for update;

  if not found then
    return jsonb_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Order not found.');
  end if;

  v_note := coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Status updated to ' || p_status || ' by administrator.');
  v_next_history := jsonb_build_array(
    jsonb_build_object('status', p_status, 'timestamp', now(), 'note', v_note)
  ) || coalesce(v_order.history, '[]'::jsonb);

  update public.orders
  set
    status = p_status,
    history = v_next_history,
    updated_at = now()
  where id::text = v_order.id::text
  returning to_jsonb(orders.*) into v_updated_order;

  if p_status = 'Cancelled' and coalesce(v_order.status, '') <> 'Cancelled' then
    for v_item in select * from jsonb_array_elements(coalesce(v_order.items, '[]'::jsonb))
    loop
      v_qty := greatest(0, coalesce((v_item->>'quantity')::integer, 0));
      if v_qty > 0 then
        update public.products
        set stock = stock + v_qty, updated_at = now()
        where id::text = (v_item->>'productId');
      end if;
    end loop;
  end if;

  return jsonb_build_object('success', true, 'order', v_updated_order);
end;
$$;

revoke all on function public.admin_update_order_status_with_token(text, text, text, text) from public;
grant execute on function public.admin_update_order_status_with_token(text, text, text, text) to anon, authenticated, service_role;

create or replace function public.admin_clear_demo_orders_with_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_count integer := 0;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  delete from public.orders where is_demo = true;
  get diagnostics v_count = row_count;

  return jsonb_build_object('success', true, 'clearedCount', v_count);
end;
$$;

revoke all on function public.admin_clear_demo_orders_with_token(text) from public;
grant execute on function public.admin_clear_demo_orders_with_token(text) to anon, authenticated, service_role;

create or replace function public.admin_delete_order_with_token(
  p_token text,
  p_order_id text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_clean_id text := trim(coalesce(p_order_id, ''));
  v_count integer := 0;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  if v_clean_id = '' then
    return jsonb_build_object('success', false, 'code', 'INVALID_ID', 'error', 'Order ID is required.');
  end if;

  delete from public.order_items where order_id::text = v_clean_id;
  delete from public.orders where id::text = v_clean_id;
  get diagnostics v_count = row_count;

  if v_count = 0 then
    return jsonb_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Order not found.');
  end if;

  return jsonb_build_object('success', true, 'deletedCount', v_count);
exception
  when others then
    return jsonb_build_object('success', false, 'code', coalesce(sqlstate, 'DB_ERROR'), 'error', sqlerrm);
end;
$$;

revoke all on function public.admin_delete_order_with_token(text, text) from public;
grant execute on function public.admin_delete_order_with_token(text, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. ADMIN PRODUCT & CATEGORY CRUD RPCs (Schema-agnostic PK support)
-- ----------------------------------------------------------------------------
create or replace function public.admin_save_product_with_token(
  p_token text,
  p_product jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_raw_id text := nullif(trim(coalesce(p_product->>'id', '')), '');
  v_id_type text;
  v_exists boolean := false;
  v_images text[];
  v_category_ids text[];
  v_sizes text[];
  v_colors jsonb;
  v_orig_price numeric(10,2);
  v_result jsonb;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  if trim(coalesce(p_product->>'name', '')) = '' then
    return jsonb_build_object('success', false, 'code', 'VALIDATION', 'error', 'Product name is required.');
  end if;

  select coalesce(array_agg(x), '{}'::text[])
    into v_images
  from jsonb_array_elements_text(coalesce(p_product->'images', '[]'::jsonb)) as x;

  select coalesce(array_agg(x), '{}'::text[])
    into v_category_ids
  from jsonb_array_elements_text(coalesce(p_product->'category_ids', p_product->'categoryIds', '[]'::jsonb)) as x;

  select coalesce(array_agg(x), array['Standard']::text[])
    into v_sizes
  from jsonb_array_elements_text(coalesce(p_product->'sizes', '[]'::jsonb)) as x;
  if coalesce(array_length(v_sizes, 1), 0) = 0 then
    v_sizes := array['Standard']::text[];
  end if;

  v_colors := coalesce(p_product->'colors', '[]'::jsonb);

  if (p_product ? 'original_price') then
    v_orig_price := nullif(trim(coalesce(p_product->>'original_price', '')), '')::numeric;
  elsif (p_product ? 'originalPrice') then
    v_orig_price := nullif(trim(coalesce(p_product->>'originalPrice', '')), '')::numeric;
  else
    v_orig_price := null;
  end if;

  if v_raw_id is not null then
    select exists(select 1 from public.products where id::text = v_raw_id) into v_exists;
  end if;

  if v_exists then
    update public.products
    set
      name = trim(p_product->>'name'),
      sku = trim(coalesce(nullif(p_product->>'sku', ''), sku)),
      description = coalesce(p_product->>'description', ''),
      price = greatest(0, coalesce((p_product->>'price')::numeric, 0)),
      original_price = case
        when v_orig_price is not null and v_orig_price >= greatest(0, coalesce((p_product->>'price')::numeric, 0)) then v_orig_price
        else null
      end,
      stock = greatest(0, coalesce((p_product->>'stock')::integer, 0)),
      images = v_images,
      category_ids = v_category_ids,
      sizes = v_sizes,
      colors = v_colors,
      featured = coalesce((p_product->>'featured')::boolean, false),
      new_arrival = coalesce((p_product->>'new_arrival')::boolean, (p_product->>'newArrival')::boolean, false),
      on_sale = coalesce((p_product->>'on_sale')::boolean, (p_product->>'onSale')::boolean, false),
      published = coalesce((p_product->>'published')::boolean, true),
      is_demo = coalesce((p_product->>'is_demo')::boolean, (p_product->>'isDemo')::boolean, is_demo),
      updated_at = now()
    where id::text = v_raw_id
    returning to_jsonb(products.*) into v_result;

    return jsonb_build_object('success', true, 'product', v_result);
  end if;

  select data_type
    into v_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'products' and column_name = 'id'
  limit 1;

  if v_id_type in ('bigint', 'integer') then
    insert into public.products (
      name, sku, description, price, original_price, stock,
      images, category_ids, sizes, colors,
      featured, new_arrival, on_sale, published, is_demo, created_at, updated_at
    ) values (
      trim(p_product->>'name'),
      trim(coalesce(nullif(p_product->>'sku', ''), 'FFP-' || floor(1000 + random() * 9000)::integer::text)),
      coalesce(p_product->>'description', ''),
      greatest(0, coalesce((p_product->>'price')::numeric, 0)),
      case
        when v_orig_price is not null and v_orig_price >= greatest(0, coalesce((p_product->>'price')::numeric, 0)) then v_orig_price
        else null
      end,
      greatest(0, coalesce((p_product->>'stock')::integer, 0)),
      v_images,
      v_category_ids,
      v_sizes,
      v_colors,
      coalesce((p_product->>'featured')::boolean, false),
      coalesce((p_product->>'new_arrival')::boolean, (p_product->>'newArrival')::boolean, true),
      coalesce((p_product->>'on_sale')::boolean, (p_product->>'onSale')::boolean, false),
      coalesce((p_product->>'published')::boolean, true),
      coalesce((p_product->>'is_demo')::boolean, (p_product->>'isDemo')::boolean, false),
      now(),
      now()
    )
    returning to_jsonb(products.*) into v_result;
  elsif v_id_type = 'uuid' then
    insert into public.products (
      id, name, sku, description, price, original_price, stock,
      images, category_ids, sizes, colors,
      featured, new_arrival, on_sale, published, is_demo, created_at, updated_at
    ) values (
      gen_random_uuid(),
      trim(p_product->>'name'),
      trim(coalesce(nullif(p_product->>'sku', ''), 'FFP-' || floor(1000 + random() * 9000)::integer::text)),
      coalesce(p_product->>'description', ''),
      greatest(0, coalesce((p_product->>'price')::numeric, 0)),
      case
        when v_orig_price is not null and v_orig_price >= greatest(0, coalesce((p_product->>'price')::numeric, 0)) then v_orig_price
        else null
      end,
      greatest(0, coalesce((p_product->>'stock')::integer, 0)),
      v_images,
      v_category_ids,
      v_sizes,
      v_colors,
      coalesce((p_product->>'featured')::boolean, false),
      coalesce((p_product->>'new_arrival')::boolean, (p_product->>'newArrival')::boolean, true),
      coalesce((p_product->>'on_sale')::boolean, (p_product->>'onSale')::boolean, false),
      coalesce((p_product->>'published')::boolean, true),
      coalesce((p_product->>'is_demo')::boolean, (p_product->>'isDemo')::boolean, false),
      now(),
      now()
    )
    returning to_jsonb(products.*) into v_result;
  else
    insert into public.products (
      id, name, sku, description, price, original_price, stock,
      images, category_ids, sizes, colors,
      featured, new_arrival, on_sale, published, is_demo, created_at, updated_at
    ) values (
      coalesce(v_raw_id, 'prod-' || replace(gen_random_uuid()::text, '-', '')),
      trim(p_product->>'name'),
      trim(coalesce(nullif(p_product->>'sku', ''), 'FFP-' || floor(1000 + random() * 9000)::integer::text)),
      coalesce(p_product->>'description', ''),
      greatest(0, coalesce((p_product->>'price')::numeric, 0)),
      case
        when v_orig_price is not null and v_orig_price >= greatest(0, coalesce((p_product->>'price')::numeric, 0)) then v_orig_price
        else null
      end,
      greatest(0, coalesce((p_product->>'stock')::integer, 0)),
      v_images,
      v_category_ids,
      v_sizes,
      v_colors,
      coalesce((p_product->>'featured')::boolean, false),
      coalesce((p_product->>'new_arrival')::boolean, (p_product->>'newArrival')::boolean, true),
      coalesce((p_product->>'on_sale')::boolean, (p_product->>'onSale')::boolean, false),
      coalesce((p_product->>'published')::boolean, true),
      coalesce((p_product->>'is_demo')::boolean, (p_product->>'isDemo')::boolean, false),
      now(),
      now()
    )
    returning to_jsonb(products.*) into v_result;
  end if;

  return jsonb_build_object('success', true, 'product', v_result);
exception
  when others then
    return jsonb_build_object('success', false, 'code', coalesce(sqlstate, 'DB_ERROR'), 'error', sqlerrm);
end;
$$;

revoke all on function public.admin_save_product_with_token(text, jsonb) from public;
grant execute on function public.admin_save_product_with_token(text, jsonb) to anon, authenticated, service_role;

create or replace function public.admin_delete_product_with_token(
  p_token text,
  p_product_id text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_count integer := 0;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  delete from public.products where id::text = trim(coalesce(p_product_id, ''));
  get diagnostics v_count = row_count;

  return jsonb_build_object('success', true, 'deletedCount', v_count);
end;
$$;

revoke all on function public.admin_delete_product_with_token(text, text) from public;
grant execute on function public.admin_delete_product_with_token(text, text) to anon, authenticated, service_role;

create or replace function public.admin_save_category_with_token(
  p_token text,
  p_category jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_raw_id text := nullif(trim(coalesce(p_category->>'id', '')), '');
  v_id_type text;
  v_exists boolean := false;
  v_result jsonb;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  if trim(coalesce(p_category->>'name', '')) = '' then
    return jsonb_build_object('success', false, 'code', 'VALIDATION', 'error', 'Category name is required.');
  end if;

  if v_raw_id is not null then
    select exists(select 1 from public.categories where id::text = v_raw_id) into v_exists;
  end if;

  if v_exists then
    update public.categories
    set
      name = trim(p_category->>'name'),
      slug = trim(coalesce(nullif(p_category->>'slug', ''), slug)),
      description = coalesce(p_category->>'description', ''),
      image = coalesce(p_category->>'image', ''),
      display_order = coalesce((p_category->>'display_order')::integer, (p_category->>'displayOrder')::integer, display_order),
      featured = coalesce((p_category->>'featured')::boolean, true),
      updated_at = now()
    where id::text = v_raw_id
    returning to_jsonb(categories.*) into v_result;

    return jsonb_build_object('success', true, 'category', v_result);
  end if;

  select data_type
    into v_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'categories' and column_name = 'id'
  limit 1;

  if v_id_type in ('bigint', 'integer') then
    insert into public.categories (
      name, slug, description, image, display_order, featured, updated_at
    ) values (
      trim(p_category->>'name'),
      trim(coalesce(nullif(p_category->>'slug', ''), 'cat-' || replace(gen_random_uuid()::text, '-', ''))),
      coalesce(p_category->>'description', ''),
      coalesce(p_category->>'image', ''),
      coalesce((p_category->>'display_order')::integer, (p_category->>'displayOrder')::integer, 1),
      coalesce((p_category->>'featured')::boolean, true),
      now()
    )
    returning to_jsonb(categories.*) into v_result;
  elsif v_id_type = 'uuid' then
    insert into public.categories (
      id, name, slug, description, image, display_order, featured, updated_at
    ) values (
      gen_random_uuid(),
      trim(p_category->>'name'),
      trim(coalesce(nullif(p_category->>'slug', ''), 'cat-' || replace(gen_random_uuid()::text, '-', ''))),
      coalesce(p_category->>'description', ''),
      coalesce(p_category->>'image', ''),
      coalesce((p_category->>'display_order')::integer, (p_category->>'displayOrder')::integer, 1),
      coalesce((p_category->>'featured')::boolean, true),
      now()
    )
    returning to_jsonb(categories.*) into v_result;
  else
    insert into public.categories (
      id, name, slug, description, image, display_order, featured, updated_at
    ) values (
      coalesce(v_raw_id, 'cat-' || replace(gen_random_uuid()::text, '-', '')),
      trim(p_category->>'name'),
      trim(coalesce(nullif(p_category->>'slug', ''), 'cat-' || replace(gen_random_uuid()::text, '-', ''))),
      coalesce(p_category->>'description', ''),
      coalesce(p_category->>'image', ''),
      coalesce((p_category->>'display_order')::integer, (p_category->>'displayOrder')::integer, 1),
      coalesce((p_category->>'featured')::boolean, true),
      now()
    )
    returning to_jsonb(categories.*) into v_result;
  end if;

  return jsonb_build_object('success', true, 'category', v_result);
exception
  when others then
    return jsonb_build_object('success', false, 'code', coalesce(sqlstate, 'DB_ERROR'), 'error', sqlerrm);
end;
$$;

revoke all on function public.admin_save_category_with_token(text, jsonb) from public;
grant execute on function public.admin_save_category_with_token(text, jsonb) to anon, authenticated, service_role;

create or replace function public.admin_reorder_categories_with_token(
  p_token text,
  p_category_ids text[]
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  i integer;
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  if p_category_ids is not null then
    for i in 1..coalesce(array_length(p_category_ids, 1), 0)
    loop
      update public.categories
      set display_order = i, updated_at = now()
      where id::text = p_category_ids[i];
    end loop;
  end if;

  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_reorder_categories_with_token(text, text[]) from public;
grant execute on function public.admin_reorder_categories_with_token(text, text[]) to anon, authenticated, service_role;

create or replace function public.admin_delete_category_with_token(
  p_token text,
  p_category_id text,
  p_reassign_to_id text default 'none'
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth text;
  v_prod record;
  v_next_ids text[];
begin
  v_auth := public._verify_admin_token(p_token);
  if v_auth <> 'OK' then
    return jsonb_build_object(
      'success', false,
      'code', v_auth,
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  for v_prod in
    select id, category_ids
    from public.products
    where p_category_id = any(category_ids)
  loop
    v_next_ids := array_remove(v_prod.category_ids, p_category_id);
    if p_reassign_to_id is not null and p_reassign_to_id <> '' and p_reassign_to_id <> 'none' then
      if not (p_reassign_to_id = any(v_next_ids)) then
        v_next_ids := array_append(v_next_ids, p_reassign_to_id);
      end if;
    end if;

    update public.products
    set category_ids = coalesce(v_next_ids, '{}'::text[]), updated_at = now()
    where id = v_prod.id;
  end loop;

  delete from public.categories where id::text = trim(coalesce(p_category_id, ''));
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_delete_category_with_token(text, text, text) from public;
grant execute on function public.admin_delete_category_with_token(text, text, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. HARDEN create_verified_order (Safe when website_settings row missing,
--    supports bigint/uuid/text PKs, and grants execute to anon & authenticated)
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
  v_enable_delivery boolean := true;
  v_fee_in_dhaka numeric(10,2) := 100.00;
  v_fee_out_of_dhaka numeric(10,2) := 120.00;
  v_label_in_dhaka text := 'In Dhaka';
  v_label_out_of_dhaka text := 'Out of Dhaka';
  v_subtotal numeric(10,2) := 0;
  v_shipping numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_qty integer;
  v_line_total numeric(10,2);
  v_verified_items jsonb := '[]'::jsonb;
  v_delivery_zone text := 'Free Delivery';
  v_orders_id_type text;
  v_order_items_order_id_type text;
  v_created_order_id text;
  v_created_bigint_id bigint;
  v_created_uuid_id uuid;
  v_prod_image text;
  v_history jsonb;
begin
  if trim(coalesce(p_customer_name, '')) = ''
     or trim(coalesce(p_customer_phone, '')) = ''
     or trim(coalesce(p_delivery_address, '')) = ''
     or trim(coalesce(p_city, '')) = '' then
    raise exception 'Complete customer contact and delivery address details are required.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item.';
  end if;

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

  select
    coalesce(enable_delivery_fee, true),
    coalesce(delivery_fee_in_dhaka, 100.00),
    coalesce(delivery_fee_out_of_dhaka, 120.00),
    coalesce(nullif(trim(delivery_in_dhaka_label), ''), 'In Dhaka'),
    coalesce(nullif(trim(delivery_out_of_dhaka_label), ''), 'Out of Dhaka')
  into
    v_enable_delivery,
    v_fee_in_dhaka,
    v_fee_out_of_dhaka,
    v_label_in_dhaka,
    v_label_out_of_dhaka
  from public.website_settings
  where id = 1
  limit 1;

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

  if coalesce(v_enable_delivery, true) = false then
    v_shipping := 0;
    v_delivery_zone := 'Free Delivery';
  elsif p_delivery_zone is not null and (
    lower(p_delivery_zone) = 'out_of_dhaka'
    or lower(p_delivery_zone) = 'out of dhaka'
    or lower(p_delivery_zone) = lower(v_label_out_of_dhaka)
  ) then
    v_shipping := v_fee_out_of_dhaka;
    v_delivery_zone := v_label_out_of_dhaka;
  else
    v_shipping := v_fee_in_dhaka;
    v_delivery_zone := v_label_in_dhaka;
  end if;

  v_total := v_subtotal + v_shipping;
  v_history := jsonb_build_array(
    jsonb_build_object('status', 'Pending', 'timestamp', now(), 'note', 'Order verified and confirmed in database')
  );

  select data_type into v_orders_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders' and column_name = 'id'
  limit 1;

  select data_type into v_order_items_order_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'order_items' and column_name = 'order_id'
  limit 1;

  if v_orders_id_type in ('bigint', 'integer') then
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
  elsif v_orders_id_type = 'uuid' then
    insert into public.orders (
      id, user_id, order_number, idempotency_key, customer_name, customer_phone, customer_email,
      delivery_address, city, postal_code, order_notes, subtotal, shipping_fee, total,
      delivery_zone, status, is_demo, checkout_source, items, history
    ) values (
      gen_random_uuid(),
      v_uid, p_order_number, p_idempotency_key, trim(p_customer_name), trim(p_customer_phone), nullif(trim(coalesce(p_customer_email, '')), ''),
      trim(p_delivery_address), trim(p_city), nullif(trim(coalesce(p_postal_code, '')), ''), nullif(trim(coalesce(p_order_notes, '')), ''),
      v_subtotal, v_shipping, v_total,
      v_delivery_zone, 'Pending', false, case when p_checkout_source = 'cart' then 'cart' else 'buy_now' end,
      v_verified_items, v_history
    )
    returning id into v_created_uuid_id;

    v_created_order_id := v_created_uuid_id::text;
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
    if v_order_items_order_id_type in ('bigint', 'integer') then
      insert into public.order_items (
        order_id, product_id, product_name, sku, image, size, color, quantity, unit_price, line_total
      ) values (
        v_created_order_id::bigint,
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
    elsif v_order_items_order_id_type = 'uuid' then
      insert into public.order_items (
        order_id, product_id, product_name, sku, image, size, color, quantity, unit_price, line_total
      ) values (
        v_created_order_id::uuid,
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
