-- Strava import (personal pre-fill only).
-- Tokens live in the private schema, readable only by the server (service_role)
-- through the functions below. Nothing from Strava is stored except the
-- connection itself; a member's Strava runs are fetched on demand and shown
-- only to that member, who decides what to log.
create schema if not exists private;

create table if not exists private.strava_connections (
  member_id uuid primary key references public.members(id) on delete cascade,
  athlete_id bigint not null,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  scope text,
  connected_at timestamptz not null default now()
);

-- One-time OAuth "state" values (anti-forgery, 15 minute life, single use).
create table if not exists private.strava_states (
  nonce text primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now()
);

revoke all on private.strava_connections, private.strava_states from public, anon, authenticated;

-- Is the signed-in member connected? (Only ever answers about yourself.)
create or replace function public.strava_connected() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.strava_connections where member_id = public.current_member_id());
$$;
revoke all on function public.strava_connected() from public, anon;
grant execute on function public.strava_connected() to authenticated;

-- Server-only helpers (service_role).
create or replace function public.strava_new_state(p_member uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare n text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from private.strava_states where created_at < now() - interval '15 minutes';
  insert into private.strava_states (nonce, member_id) values (n, p_member);
  return n;
end $$;

create or replace function public.strava_take_state(p_nonce text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid;
begin
  delete from private.strava_states where nonce = p_nonce and created_at > now() - interval '15 minutes'
  returning member_id into m;
  return m;
end $$;

create or replace function public.strava_save(p_member uuid, p_athlete bigint, p_access text, p_refresh text, p_expires timestamptz, p_scope text)
returns void language sql security definer set search_path = '' as $$
  insert into private.strava_connections (member_id, athlete_id, access_token, refresh_token, expires_at, scope)
  values (p_member, p_athlete, p_access, p_refresh, p_expires, p_scope)
  on conflict (member_id) do update set athlete_id = excluded.athlete_id, access_token = excluded.access_token,
    refresh_token = excluded.refresh_token, expires_at = excluded.expires_at,
    scope = coalesce(excluded.scope, private.strava_connections.scope);
$$;

create or replace function public.strava_get(p_member uuid)
returns table (athlete_id bigint, access_token text, refresh_token text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select athlete_id, access_token, refresh_token, expires_at from private.strava_connections where member_id = p_member;
$$;

create or replace function public.strava_forget(p_member uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.strava_connections where member_id = p_member;
$$;

do $$
declare f text;
begin
  foreach f in array array['strava_new_state(uuid)','strava_take_state(text)',
    'strava_save(uuid,bigint,text,text,timestamptz,text)','strava_get(uuid)','strava_forget(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
