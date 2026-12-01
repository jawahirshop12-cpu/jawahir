-- 006_admin_save_settings_rpc.sql
-- Reliable settings save that does not depend on the custom x-admin-session
-- header being visible to PostgREST/RLS. The function validates the exact same
-- admin session token returned by login_admin_with_username / setup_initial_admin
-- and performs the singleton website_settings upsert as SECURITY DEFINER.
--
-- Run this in the Supabase SQL Editor after migration 005.

create or replace function public.admin_save_settings_with_token(
  p_token text,
  p_settings jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token_hash text;
  v_valid boolean := false;
  v_set_clause text;
  v_record public.website_settings;
  v_result jsonb;
begin
  if p_token is null or trim(p_token) = '' then
    return jsonb_build_object(
      'success', false,
      'code', 'UNAUTHORIZED',
      'error', 'Administrator sign-in required. Please sign in again.'
    );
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
    return jsonb_build_object(
      'success', false,
      'code', 'SESSION_EXPIRED',
      'error', 'Your administrator session expired or is invalid. Please sign in again.'
    );
  end if;

  v_record := jsonb_populate_record(
    null::public.website_settings,
    coalesce(p_settings, '{}'::jsonb) || jsonb_build_object('id', 1)
  );

  if not exists (select 1 from public.website_settings where id = 1) then
    insert into public.website_settings select (v_record).*;
  end if;

  select string_agg(
    format('%I = ($1).%I', column_name, column_name),
    ', ' order by ordinal_position
  )
  into v_set_clause
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'website_settings'
    and column_name <> 'id'
    and is_generated = 'NEVER';

  if v_set_clause is null then
    return jsonb_build_object(
      'success', false,
      'code', 'SCHEMA_ERROR',
      'error', 'The website_settings table has no updatable columns.'
    );
  end if;

  execute format(
    'update public.website_settings set %s where id = 1',
    v_set_clause
  ) using v_record;

  select to_jsonb(w) into v_result from public.website_settings w where w.id = 1;

  if v_result is null then
    return jsonb_build_object(
      'success', false,
      'code', 'NOT_FOUND',
      'error', 'website_settings row (id = 1) could not be found.'
    );
  end if;

  return jsonb_build_object('success', true, 'settings', v_result);
exception
  when others then
    return jsonb_build_object(
      'success', false,
      'code', coalesce(sqlstate, 'DB_ERROR'),
      'error', sqlerrm
    );
end;
$$;

revoke all on function public.admin_save_settings_with_token(text, jsonb) from public;
grant execute on function public.admin_save_settings_with_token(text, jsonb) to anon, authenticated, service_role;
