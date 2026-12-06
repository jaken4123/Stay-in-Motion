-- Strava auto-sync (opt-in per member) + webhook bookkeeping. Additive only.
-- A member's new Strava RUNS become club runs only after they turn on
-- "Auto-log my Strava runs" themselves. Everything here is server-only.

alter table private.strava_connections add column if not exists auto_log boolean not null default false;
alter table private.strava_connections add column if not exists auto_since timestamptz;

-- One row: the webhook verify token and Strava's subscription id.
create table if not exists private.strava_config (
  id boolean primary key default true check (id),
  verify_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  subscription_id bigint
);
insert into private.strava_config (id) values (true) on conflict do nothing;

-- Which club run came from which Strava activity (so edits/deletes follow, and nothing doubles).
create table if not exists private.strava_imports (
  activity_id bigint primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  run_id uuid not null references public.runs(id) on delete cascade,
  imported_at timestamptz not null default now()
);
create index if not exists strava_imports_member on private.strava_imports (member_id);
revoke all on private.strava_config, private.strava_imports from public, anon, authenticated;

create or replace function public.strava_config_get() returns table (verify_token text, subscription_id bigint)
language sql stable security definer set search_path = '' as $$
  select verify_token, subscription_id from private.strava_config where id;
$$;

create or replace function public.strava_config_set_sub(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update private.strava_config set subscription_id = p_id where id;
$$;

create or replace function public.strava_set_auto(p_member uuid, p_on boolean) returns void
language sql security definer set search_path = '' as $$
  update private.strava_connections
     set auto_log = p_on,
         auto_since = case when p_on and not auto_log then now() when not p_on then null else auto_since end
   where member_id = p_member;
$$;

create or replace function public.strava_by_athlete(p_athlete bigint)
returns table (member_id uuid, auto_log boolean, auto_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.member_id, c.auto_log, c.auto_since from private.strava_connections c
  join public.members m on m.id = c.member_id and m.active
  where c.athlete_id = p_athlete;
$$;

create or replace function public.strava_auto_status(p_member uuid) returns table (auto_log boolean, auto_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select auto_log, auto_since from private.strava_connections where member_id = p_member;
$$;

create or replace function public.strava_imported_ids(p_member uuid) returns setof bigint
language sql stable security definer set search_path = '' as $$
  select activity_id from private.strava_imports where member_id = p_member;
$$;

-- Turn one Strava run into one club run. Skips (returns null) if this activity
-- was already imported, or if the member already logged a run that looks the
-- same (same day, within 0.05 mi), or if the numbers fail the club's checks.
create or replace function public.strava_import_run(p_member uuid, p_activity bigint, p_date date, p_miles numeric, p_seconds integer, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare rid uuid; m numeric := round(p_miles, 2);
begin
  if exists (select 1 from private.strava_imports where activity_id = p_activity) then return null; end if;
  if m <= 0 or m > 100 or p_seconds <= 0 or p_seconds > 86400 or p_seconds < m * 150 then return null; end if;
  if exists (select 1 from public.runs r where r.member_id = p_member and r.run_date = p_date and abs(r.distance_mi - m) <= 0.05) then return null; end if;
  insert into public.runs (member_id, run_date, distance_mi, duration_s, notes, client_id)
  values (p_member, p_date, m, p_seconds, nullif(left(coalesce(p_notes, ''), 500), ''), gen_random_uuid())
  returning id into rid;
  insert into private.strava_imports (activity_id, member_id, run_id) values (p_activity, p_member, rid);
  return rid;
end $$;

-- Keep an auto-imported run in step when it's edited on Strava.
create or replace function public.strava_update_import(p_activity bigint, p_date date, p_miles numeric, p_seconds integer, p_notes text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare rid uuid; m numeric := round(p_miles, 2);
begin
  select run_id into rid from private.strava_imports where activity_id = p_activity;
  if rid is null then return false; end if;
  if m <= 0 or m > 100 or p_seconds <= 0 or p_seconds > 86400 or p_seconds < m * 150 then return false; end if;
  update public.runs set run_date = p_date, distance_mi = m, duration_s = p_seconds,
         notes = nullif(left(coalesce(p_notes, ''), 500), '')
   where id = rid;
  return true;
end $$;

-- Deleted on Strava (or no longer a run) -> remove the auto-imported club run.
create or replace function public.strava_delete_import(p_activity bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  select run_id into rid from private.strava_imports where activity_id = p_activity;
  if rid is null then return false; end if;
  delete from public.runs where id = rid;
  return true;
end $$;

create or replace function public.strava_forget_athlete(p_athlete bigint) returns void
language sql security definer set search_path = '' as $$
  delete from private.strava_connections where athlete_id = p_athlete;
$$;

do $$
declare f text;
begin
  foreach f in array array['strava_config_get()','strava_config_set_sub(bigint)','strava_set_auto(uuid,boolean)',
    'strava_by_athlete(bigint)','strava_auto_status(uuid)','strava_imported_ids(uuid)',
    'strava_import_run(uuid,bigint,date,numeric,integer,text)','strava_update_import(bigint,date,numeric,integer,text)',
    'strava_delete_import(bigint)','strava_forget_athlete(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
