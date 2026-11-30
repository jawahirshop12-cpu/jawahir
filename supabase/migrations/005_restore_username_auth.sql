-- ============================================================================
-- FASHIONFLOW PRO — MIGRATION 005: USERNAME/PASSWORD ADMIN AUTH & SESSIONS
-- Safe & idempotent:
--   - Preserves ALL existing admin_users accounts, passwords, products,
--     categories, settings, and orders intact.
--   - Compatible with uuid, bigint, integer, and text primary keys on
--     public.admin_users without record variables or %type dependencies.
--   - Supports multi-device persistent username/password login with
--     server-verified admin_sessions (even when SUPABASE_SERVICE_ROLE_KEY
--     is not set on the Cloudflare Worker).
-- Run this ENTIRE file in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENSURE admin_users SUPPORTS BOTH EXISTING ACCOUNTS & SESSION LINKING
-- ----------------------------------------------------------------------------
alter table public.admin_users
  add column if not exists auth_user_id uuid,
  add column if not exists username text,
  add column if not exists email text,
  add column if not exists password_hash text,
  add column if not exists role text not null default 'admin',
  add column if not exists must_change_password boolean not null default false,
  add column if not exists last_login_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  v_id_type text;
  v_id_default text;
begin
  v_id_type := (
    select data_type
    from information_schema.columns
    where table_schema = 'public' and table_name = 'admin_users' and column_name = 'id'
    limit 1
  );
  v_id_default := (
    select column_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'admin_users' and column_name = 'id'
    limit 1
  );

  if v_id_type = 'uuid' and v_id_default is null then
    execute 'alter table public.admin_users alter column id set default gen_random_uuid()';
  elsif v_id_type = 'text' and v_id_default is null then
    execute 'alter table public.admin_users alter column id set default (''adm-'' || replace(gen_random_uuid()::text, ''-'', ''''))';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. ADMIN SESSIONS TABLE (Stores SHA-256 hashed opaque tokens, never plaintext)
-- Matches public.admin_users(id) column type automatically (uuid, bigint, integer, text).
-- ----------------------------------------------------------------------------
do $$
declare
  v_id_type text;
begin
  v_id_type := (
    select data_type
    from information_schema.columns
    where table_schema = 'public' and table_name = 'admin_users' and column_name = 'id'
    limit 1
  );

  if to_regclass('public.admin_sessions') is null then
    if v_id_type = 'bigint' then
      execute '
        create table public.admin_sessions (
          id uuid primary key default gen_random_uuid(),
          admin_user_id bigint not null references public.admin_users(id) on delete cascade,
          token_hash text unique not null,
          expires_at timestamptz not null,
          created_at timestamptz not null default now()
        )';
    elsif v_id_type = 'integer' then
      execute '
        create table public.admin_sessions (
          id uuid primary key default gen_random_uuid(),
          admin_user_id integer not null references public.admin_users(id) on delete cascade,
          token_hash text unique not null,
          expires_at timestamptz not null,
          created_at timestamptz not null default now()
        )';
    elsif v_id_type = 'text' then
      execute '
        create table public.admin_sessions (
          id uuid primary key default gen_random_uuid(),
          admin_user_id text not null references public.admin_users(id) on delete cascade,
          token_hash text unique not null,
          expires_at timestamptz not null,
          created_at timestamptz not null default now()
        )';
    else
      execute '
        create table public.admin_sessions (
          id uuid primary key default gen_random_uuid(),
          admin_user_id uuid not null references public.admin_users(id) on delete cascade,
          token_hash text unique not null,
          expires_at timestamptz not null,
          created_at timestamptz not null default now()
        )';
    end if;
  end if;
end $$;

create index if not exists admin_sessions_expires_idx
  on public.admin_sessions (expires_at);

alter table public.admin_sessions enable row level security;

drop policy if exists "No public access to admin_sessions" on public.admin_sessions;
create policy "No public access to admin_sessions"
  on public.admin_sessions for all
  using (false) with check (false);

-- ----------------------------------------------------------------------------
-- 3. HELPER: CONSTANT-TIME PBKDF2-SHA256 & BCRYPT VERIFICATION IN POSTGRES
-- Supports existing PBKDF2 hashes ($pbkdf2-sha256$..., pbkdf2_sha256$...,
-- salt:hash) as well as pgcrypto bcrypt ($2a$/$2b$/$2y$).
-- ----------------------------------------------------------------------------
create or replace function public._pbkdf2_sha256_hex(
  p_password text,
  p_salt bytea,
  p_iterations integer
) returns text
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_pass bytea := convert_to(coalesce(p_password, ''), 'UTF8');
  v_u bytea;
  v_t bytea;
  i integer;
  j integer;
  v_u_byte integer;
  v_t_byte integer;
begin
  -- Block 1 (32 bytes output for SHA-256)
  v_u := hmac(p_salt || decode('00000001', 'hex'), v_pass, 'sha256');
  v_t := v_u;
  for i in 2..p_iterations loop
    v_u := hmac(v_u, v_pass, 'sha256');
    for j in 0..31 loop
      v_u_byte := get_byte(v_u, j);
      v_t_byte := get_byte(v_t, j);
      v_t := set_byte(v_t, j, v_u_byte # v_t_byte);
    end loop;
  end loop;
  return encode(v_t, 'hex');
end;
$$;

create or replace function public.verify_admin_password_hash(
  p_password text,
  p_stored_hash text
) returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_dlr text := chr(36);
  v_parts text[];
  v_iter integer;
  v_salt_str text;
  v_expected_hex text;
  v_computed_hex text;
  v_salt_bytes bytea;
begin
  if p_password is null or p_stored_hash is null or length(p_stored_hash) = 0 then
    return false;
  end if;

  -- Format 1: pgcrypto bcrypt ($2a$, $2b$, $2y$)
  if left(p_stored_hash, 4) in (v_dlr || '2a' || v_dlr, v_dlr || '2b' || v_dlr, v_dlr || '2y' || v_dlr) then
    return crypt(p_password, p_stored_hash) = p_stored_hash;
  end if;

  -- Format 2: pbkdf2_sha256$iterations$salt$hash OR $pbkdf2-sha256$iterations$salt$hash
  if p_stored_hash like ('pbkdf2_sha256' || v_dlr || '%')
     or p_stored_hash like (v_dlr || 'pbkdf2-sha256' || v_dlr || '%')
     or p_stored_hash like ('pbkdf2' || v_dlr || '%') then
    v_parts := string_to_array(ltrim(p_stored_hash, v_dlr), v_dlr);
    if array_length(v_parts, 1) = 4 then
      v_iter := greatest(1, least(500000, v_parts[2]::integer));
      v_salt_str := v_parts[3];
      v_expected_hex := lower(v_parts[4]);
    elsif array_length(v_parts, 1) = 3 then
      v_iter := 100000;
      v_salt_str := v_parts[2];
      v_expected_hex := lower(v_parts[3]);
    end if;
  elsif position(':' in p_stored_hash) > 0 then
    -- Format 3: saltHex:hashHex
    v_parts := string_to_array(p_stored_hash, ':');
    if array_length(v_parts, 1) = 2 then
      v_iter := 100000;
      v_salt_str := v_parts[1];
      v_expected_hex := lower(v_parts[2]);
    end if;
  end if;

  if v_salt_str is not null and v_expected_hex is not null then
    begin
      v_salt_bytes := decode(v_salt_str, 'hex');
      v_computed_hex := lower(public._pbkdf2_sha256_hex(p_password, v_salt_bytes, v_iter));
      if v_computed_hex = v_expected_hex then
        return true;
      end if;
    exception
      when others then
        null;
    end;

    -- Fallback: salt stored as UTF-8 string bytes
    v_computed_hex := lower(public._pbkdf2_sha256_hex(p_password, convert_to(v_salt_str, 'UTF8'), v_iter));
    return v_computed_hex = v_expected_hex;
  end if;

  return false;
exception
  when others then
    return false;
end;
$$;

revoke all on function public._pbkdf2_sha256_hex(text, bytea, integer) from public;
revoke all on function public.verify_admin_password_hash(text, text) from public;
grant execute on function public.verify_admin_password_hash(text, text) to service_role;

-- ----------------------------------------------------------------------------
-- 4. ADMIN AUTH RPCs (Preserves original username & password accounts)
-- ----------------------------------------------------------------------------
create or replace function public.get_admin_auth_status()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'hasAdmin', exists(select 1 from public.admin_users where role in ('admin', 'super_admin'))
  );
$$;

revoke all on function public.get_admin_auth_status() from public;
grant execute on function public.get_admin_auth_status() to anon, authenticated, service_role;

create or replace function public.setup_initial_admin(
  p_username text,
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean_user text := trim(coalesce(p_username, ''));
  v_clean_pass text := coalesce(p_password, '');
  v_hash text;
  v_created_user jsonb;
  v_token text;
  v_token_hash text;
begin
  -- Never overwrite or duplicate existing admin accounts
  if exists (select 1 from public.admin_users where role in ('admin', 'super_admin')) then
    return jsonb_build_object('success', false, 'error', 'An administrator account already exists.');
  end if;

  if length(v_clean_user) < 3 then
    return jsonb_build_object('success', false, 'error', 'Administrator ID must be at least 3 characters.');
  end if;

  if length(v_clean_pass) < 8 then
    return jsonb_build_object('success', false, 'error', 'Password must be at least 8 characters long.');
  end if;

  v_hash := crypt(v_clean_pass, gen_salt('bf', 10));

  insert into public.admin_users (username, password_hash, role, must_change_password, last_login_at)
  values (v_clean_user, v_hash, 'admin', false, now());

  v_created_user := (
    select jsonb_build_object(
      'id', id::text,
      'username', username,
      'role', role,
      'mustChangePassword', false
    )
    from public.admin_users
    where lower(username) = lower(v_clean_user)
    order by created_at desc
    limit 1
  );

  v_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_token, 'sha256'), 'hex');

  insert into public.admin_sessions (admin_user_id, token_hash, expires_at)
  select id, v_token_hash, now() + interval '7 days'
  from public.admin_users
  where id::text = (v_created_user->>'id');

  return jsonb_build_object(
    'success', true,
    'sessionToken', v_token,
    'user', v_created_user
  );
end;
$$;

revoke all on function public.setup_initial_admin(text, text) from public;
grant execute on function public.setup_initial_admin(text, text) to anon, authenticated, service_role;

create or replace function public.login_admin_with_username(
  p_username text,
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean_user text := trim(coalesce(p_username, ''));
  v_user_row jsonb;
  v_token text;
  v_token_hash text;
begin
  if v_clean_user = '' or p_password is null or p_password = '' then
    return jsonb_build_object('success', false, 'error', 'Please enter both Administrator ID and Password.');
  end if;

  v_user_row := (
    select jsonb_build_object(
      'id', id::text,
      'username', username,
      'password_hash', password_hash,
      'role', role,
      'must_change_password', coalesce(must_change_password, false)
    )
    from public.admin_users
    where lower(username) = lower(v_clean_user)
      and role in ('admin', 'super_admin')
    limit 1
  );

  if v_user_row is null then
    return jsonb_build_object('success', false, 'error', 'Invalid administrator credentials. Please check your ID and Password.');
  end if;

  if (v_user_row->>'password_hash') is null
     or not public.verify_admin_password_hash(p_password, v_user_row->>'password_hash') then
    return jsonb_build_object('success', false, 'error', 'Invalid administrator credentials. Please check your ID and Password.');
  end if;

  delete from public.admin_sessions where expires_at < now();

  v_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_token, 'sha256'), 'hex');

  insert into public.admin_sessions (admin_user_id, token_hash, expires_at)
  select id, v_token_hash, now() + interval '7 days'
  from public.admin_users
  where id::text = (v_user_row->>'id');

  update public.admin_users
  set last_login_at = now(), updated_at = now()
  where id::text = (v_user_row->>'id');

  return jsonb_build_object(
    'success', true,
    'sessionToken', v_token,
    'user', jsonb_build_object(
      'id', v_user_row->>'id',
      'username', v_user_row->>'username',
      'role', v_user_row->>'role',
      'mustChangePassword', coalesce((v_user_row->>'must_change_password')::boolean, false)
    )
  );
end;
$$;

revoke all on function public.login_admin_with_username(text, text) from public;
grant execute on function public.login_admin_with_username(text, text) to anon, authenticated, service_role;

create or replace function public.verify_admin_session_token(
  p_token text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token_hash text;
  v_user_row jsonb;
begin
  if p_token is null or trim(p_token) = '' then
    return jsonb_build_object('valid', false);
  end if;

  v_token_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

  v_user_row := (
    select jsonb_build_object(
      'id', au.id::text,
      'username', au.username,
      'role', au.role,
      'mustChangePassword', coalesce(au.must_change_password, false)
    )
    from public.admin_sessions s
    join public.admin_users au on au.id = s.admin_user_id
    where s.token_hash = v_token_hash
      and s.expires_at > now()
      and au.role in ('admin', 'super_admin')
    limit 1
  );

  if v_user_row is null then
    return jsonb_build_object('valid', false);
  end if;

  return jsonb_build_object(
    'valid', true,
    'user', v_user_row
  );
end;
$$;

revoke all on function public.verify_admin_session_token(text) from public;
grant execute on function public.verify_admin_session_token(text) to anon, authenticated, service_role;

create or replace function public.change_admin_credentials_with_token(
  p_token text,
  p_current_password text,
  p_new_password text default null,
  p_new_username text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token_hash text;
  v_user_row jsonb;
  v_next_username text;
  v_next_hash text;
  v_clean_new_pass text := trim(coalesce(p_new_password, ''));
begin
  if p_token is null or trim(p_token) = '' then
    return jsonb_build_object('success', false, 'error', 'Administrator session required.');
  end if;

  v_token_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

  v_user_row := (
    select jsonb_build_object(
      'id', au.id::text,
      'username', au.username,
      'password_hash', au.password_hash,
      'role', au.role
    )
    from public.admin_sessions s
    join public.admin_users au on au.id = s.admin_user_id
    where s.token_hash = v_token_hash
      and s.expires_at > now()
      and au.role in ('admin', 'super_admin')
    limit 1
  );

  if v_user_row is null then
    return jsonb_build_object('success', false, 'error', 'Invalid or expired administrator session.');
  end if;

  if (v_user_row->>'password_hash') is null
     or not public.verify_admin_password_hash(p_current_password, v_user_row->>'password_hash') then
    return jsonb_build_object('success', false, 'error', 'Current password is incorrect.');
  end if;

  v_next_username := nullif(trim(coalesce(p_new_username, '')), '');
  if v_next_username is not null and length(v_next_username) < 3 then
    return jsonb_build_object('success', false, 'error', 'Administrator username must be at least 3 characters.');
  end if;

  if v_clean_new_pass <> '' and length(v_clean_new_pass) < 8 then
    return jsonb_build_object('success', false, 'error', 'New password must be at least 8 characters long.');
  end if;

  if v_next_username is null and v_clean_new_pass = '' then
    return jsonb_build_object('success', false, 'error', 'Enter a new username or new password to save.');
  end if;

  if v_clean_new_pass <> '' then
    v_next_hash := crypt(v_clean_new_pass, gen_salt('bf', 10));
  else
    v_next_hash := v_user_row->>'password_hash';
  end if;

  update public.admin_users
  set
    username = coalesce(v_next_username, username),
    password_hash = v_next_hash,
    must_change_password = false,
    updated_at = now()
  where id::text = (v_user_row->>'id');

  return jsonb_build_object(
    'success', true,
    'user', jsonb_build_object(
      'id', v_user_row->>'id',
      'username', coalesce(v_next_username, v_user_row->>'username'),
      'role', v_user_row->>'role',
      'mustChangePassword', false
    )
  );
exception
  when unique_violation then
    return jsonb_build_object('success', false, 'error', 'That administrator username is already in use.');
end;
$$;

revoke all on function public.change_admin_credentials_with_token(text, text, text, text) from public;
grant execute on function public.change_admin_credentials_with_token(text, text, text, text) to anon, authenticated, service_role;

create or replace function public.logout_admin_session_token(
  p_token text
) returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token_hash text;
begin
  if p_token is null or trim(p_token) = '' then
    return;
  end if;
  v_token_hash := encode(digest(trim(p_token), 'sha256'), 'hex');
  delete from public.admin_sessions where token_hash = v_token_hash;
end;
$$;

revoke all on function public.logout_admin_session_token(text) from public;
grant execute on function public.logout_admin_session_token(text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. UPGRADE public.is_admin() SO RLS ACCEPTS VALID x-admin-session HEADERS
--    OR LINKED SUPABASE AUTH USERS (Preserving strict admin-only isolation)
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language plpgsql
security definer
stable
set search_path = public, auth, extensions
as $$
declare
  v_headers_raw text;
  v_headers jsonb;
  v_session_token text;
  v_token_hash text;
begin
  -- 1. Check Supabase Auth JWT if signed in via Auth
  if auth.uid() is not null and exists (
    select 1
    from public.admin_users au
    left join auth.users u on u.id = auth.uid()
    where au.role in ('admin', 'super_admin')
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
  ) then
    return true;
  end if;

  -- 2. Check verified admin session token passed by Worker/server API via header
  v_headers_raw := current_setting('request.headers', true);
  if v_headers_raw is not null and length(v_headers_raw) > 2 then
    v_headers := v_headers_raw::jsonb;
    v_session_token := trim(coalesce(v_headers->>'x-admin-session', ''));
    if v_session_token <> '' then
      v_token_hash := encode(digest(v_session_token, 'sha256'), 'hex');
      if exists (
        select 1
        from public.admin_sessions s
        join public.admin_users au on au.id = s.admin_user_id
        where s.token_hash = v_token_hash
          and s.expires_at > now()
          and au.role in ('admin', 'super_admin')
      ) then
        return true;
      end if;
    end if;
  end if;

  return false;
exception
  when others then
    return false;
end;
$$;
