-- STAY IN MOTION — Version One schema
-- All authorization lives here, enforced by row-level security.
-- Group reporting uses America/Chicago; run_date is the runner's local calendar date.

-- ---------------------------------------------------------------------------
-- Private schema (not exposed through the Supabase Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema private from anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Club settings (single row)
-- ---------------------------------------------------------------------------
create table public.club_settings (
  id                    boolean primary key default true check (id),
  club_name             text not null default 'Stay in Motion',
  season_start          date not null default date '2026-12-07'
                        check (extract(isodow from season_start) = 1),
  default_team_goal_mi  numeric(7,2) not null default 50
                        check (default_team_goal_mi > 0 and default_team_goal_mi <= 1000),
  strava_club_url       text check (strava_club_url is null
                        or strava_club_url ~ '^https://(www\.)?strava\.com/clubs/[A-Za-z0-9_-]+/?$'),
  updated_at            timestamptz not null default now()
);
insert into public.club_settings default values;

-- ---------------------------------------------------------------------------
-- Members. Emails live in private.member_emails, never in a public table.
-- ---------------------------------------------------------------------------
create table public.members (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z]{2,20}$'),
  display_name   text not null check (char_length(display_name) between 1 and 40),
  short_name     text not null check (char_length(short_name) between 1 and 20),
  initials       text not null check (initials ~ '^[A-Z]{1,3}$'),
  color          text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  rotation_slot  smallint not null unique check (rotation_slot between 0 and 3),
  is_admin       boolean not null default false,
  active         boolean not null default true,
  user_id        uuid unique references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

create table private.member_emails (
  member_id  uuid primary key references public.members(id) on delete cascade,
  email      text not null unique check (email = lower(email) and email like '%_@_%')
);

insert into public.members (slug, display_name, short_name, initials, color, rotation_slot, is_admin) values
  ('jake',    'Jake Nelson',        'Jake',    'JN', '#B389FF', 0, true),
  ('chaz',    'Chaz Nelson',        'Chaz',    'CN', '#4D9EFF', 1, false),
  ('stephen', 'Stephen Edwards',    'Stephen', 'SE', '#FF5267', 2, false),
  ('jordan',  'Jordan Springwater', 'Jordan',  'JS', '#FF963D', 3, false);

-- ---------------------------------------------------------------------------
-- Identity helpers (SECURITY DEFINER so policies can call them cheaply)
-- ---------------------------------------------------------------------------
create or replace function public.current_member_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.members m
  where m.user_id = auth.uid() and m.active
$$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid() and m.active)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m
                 where m.user_id = auth.uid() and m.active and m.is_admin)
$$;

-- Called after Google sign-in. Links the signed-in auth user to the member whose
-- private email matches the verified account email. Returns the member id or null.
create or replace function public.claim_membership()
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text;
  v_member uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  select lower(u.email) into v_email
  from auth.users u
  where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then
    return null;
  end if;
  select e.member_id into v_member from private.member_emails e where e.email = v_email;
  if v_member is null then
    return null;
  end if;
  update public.members m set user_id = auth.uid()
  where m.id = v_member and m.active and (m.user_id is null or m.user_id = auth.uid());
  return public.current_member_id();
end $$;

-- ---------------------------------------------------------------------------
-- Runs
-- ---------------------------------------------------------------------------
create table public.runs (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null default public.current_member_id()
               references public.members(id) on delete restrict,
  run_date     date not null check (run_date >= date '2020-01-01'),
  distance_mi  numeric(6,2) not null check (distance_mi > 0 and distance_mi <= 100),
  duration_s   integer not null check (duration_s > 0 and duration_s <= 86400),
  notes        text check (notes is null or char_length(notes) <= 500),
  client_id    uuid not null unique,   -- idempotency key: double taps / retries insert once
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- faster than 2:30 per mile is a typo, not a run
  constraint runs_plausible_pace check (duration_s >= distance_mi * 150)
);
create index runs_member_date_idx on public.runs (member_id, run_date);
create index runs_date_idx on public.runs (run_date);

create or replace function private.runs_guard()
returns trigger language plpgsql as $$
begin
  if new.run_date > (now() at time zone 'America/Chicago')::date + 1 then
    raise exception 'run_date cannot be in the future' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    if new.member_id <> old.member_id or new.client_id <> old.client_id
       or new.created_at <> old.created_at then
      raise exception 'member_id, client_id and created_at are immutable' using errcode = '42501';
    end if;
    new.updated_at := now();
  else
    new.created_at := now();
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger runs_guard before insert or update on public.runs
  for each row execute function private.runs_guard();

-- ---------------------------------------------------------------------------
-- Personal weekly goals (append-only history; the goal that counts for a week
-- is the latest one set BEFORE that week started, so it locks at Monday 00:00 CT)
-- ---------------------------------------------------------------------------
create table public.personal_goals (
  id              bigint generated always as identity primary key,
  member_id       uuid not null default public.current_member_id()
                  references public.members(id) on delete cascade,
  weekly_goal_mi  numeric(6,2) not null check (weekly_goal_mi > 0 and weekly_goal_mi <= 300),
  set_at          timestamptz not null default now()
);
create index personal_goals_member_idx on public.personal_goals (member_id, set_at);

create or replace function private.stamp_now()
returns trigger language plpgsql as $$
begin
  new.set_at := now();
  return new;
end $$;
create trigger personal_goals_stamp before insert on public.personal_goals
  for each row execute function private.stamp_now();

-- ---------------------------------------------------------------------------
-- Team weekly challenge (admin-managed; falls back to club_settings default)
-- ---------------------------------------------------------------------------
create table public.team_goals (
  week_start  date primary key check (extract(isodow from week_start) = 1),
  goal_mi     numeric(7,2) not null check (goal_mi > 0 and goal_mi <= 1000),
  updated_by  uuid references public.members(id),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Badges: one positive + one trash-talk per saved run, enforced by a unique key.
-- ---------------------------------------------------------------------------
create type public.badge_kind as enum ('stay_in_motion', 'get_shit_on');

create table public.badges (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.runs(id) on delete cascade,
  kind          public.badge_kind not null,
  wording       text not null,
  sender_id     uuid not null default public.current_member_id() references public.members(id),
  recipient_id  uuid not null references public.members(id),
  created_at    timestamptz not null default now(),
  constraint badges_one_per_kind_per_run unique (run_id, kind),
  constraint badges_no_self_send check (sender_id <> recipient_id),
  constraint badges_wording check (
    (kind = 'stay_in_motion' and wording in ('Stay in Motion', 'Attack Your Day', 'Go Get ’Em'))
    or (kind = 'get_shit_on' and wording = 'Get Shit On 💩'))
);
create index badges_recipient_idx on public.badges (recipient_id, created_at desc);

create or replace function private.badges_stamp()
returns trigger language plpgsql as $$
begin
  new.created_at := now();
  return new;
end $$;
create trigger badges_stamp before insert on public.badges
  for each row execute function private.badges_stamp();

-- ---------------------------------------------------------------------------
-- Per-member preferences (own row only)
-- ---------------------------------------------------------------------------
create table public.member_prefs (
  member_id        uuid primary key default public.current_member_id()
                   references public.members(id) on delete cascade,
  mute_trash_talk  boolean not null default false,
  last_seen_at     timestamptz,
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Admin helpers (emails stay private: admins see only a masked form)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_member_email(p_member_id uuid, p_email text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_old text;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select email into v_old from private.member_emails where member_id = p_member_id;
  insert into private.member_emails (member_id, email)
  values (p_member_id, lower(trim(p_email)))
  on conflict (member_id) do update set email = excluded.email;
  if v_old is distinct from lower(trim(p_email)) then
    -- a new email means a new Google account must sign in and claim the seat
    update public.members set user_id = null where id = p_member_id and user_id is distinct from auth.uid();
  end if;
end $$;

create or replace function public.admin_member_status()
returns table (member_id uuid, email_masked text, linked boolean)
language sql stable security definer set search_path = '' as $$
  select m.id,
         case when e.email is null then null
              else left(e.email, 1) || '•••@' || split_part(e.email, '@', 2) end,
         m.user_id is not null
  from public.members m
  left join private.member_emails e on e.member_id = m.id
  where public.is_admin()
  order by m.rotation_slot
$$;

-- ---------------------------------------------------------------------------
-- Optional: Supabase "Before User Created" auth hook. Enable it in
-- Dashboard → Authentication → Hooks to stop unapproved Google accounts from
-- even creating an auth user. RLS already hides all data from them either way.
-- ---------------------------------------------------------------------------
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_email text := lower(event -> 'user' ->> 'email');
begin
  if v_email is not null and exists (select 1 from private.member_emails where email = v_email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'This Google account is not on the Stay in Motion roster.'));
end $$;
