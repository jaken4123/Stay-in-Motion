-- Private spaces: Gratitude, Poop Log, Vent Room.
-- Additive only: no existing table, row or policy is changed or dropped.
-- Every table is owner-only under row-level security. The only thing the crew
-- can ever read is gratitude text its author explicitly shared.

-- ---------------------------------------------------------------------------
-- Per-member private toggles (live on the owner-only member_prefs row).
-- Other runners can never see whether these are on.
-- ---------------------------------------------------------------------------
alter table public.member_prefs
  add column if not exists poop_log_enabled  boolean not null default false,
  add column if not exists vent_room_enabled boolean not null default false,
  add column if not exists vent_room_name    text check (vent_room_name is null or char_length(vent_room_name) between 1 and 30);

-- ---------------------------------------------------------------------------
-- Gratitude: two short fields, private by default
-- ---------------------------------------------------------------------------
create table public.gratitude_entries (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null default public.current_member_id()
              references public.members(id) on delete cascade,
  entry_date  date not null,
  item1       text not null default '' check (char_length(item1) <= 140),
  item2       text not null default '' check (char_length(item2) <= 140),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint gratitude_not_empty check (btrim(item1) <> '' or btrim(item2) <> '')
);
create index gratitude_member_date on public.gratitude_entries (member_id, entry_date desc);

-- What the crew can see: only the items the author picked, copied by the
-- share function below (never written directly by the app).
create table public.gratitude_shares (
  entry_id    uuid primary key references public.gratitude_entries(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  entry_date  date not null,
  share1      boolean not null,
  share2      boolean not null,
  text1       text,
  text2       text,
  shared_at   timestamptz not null default now(),
  constraint gratitude_share_something check (share1 or share2)
);

-- ---------------------------------------------------------------------------
-- Poop Log: owner-only, typed place, optional estimated weight
-- ---------------------------------------------------------------------------
create table public.poop_logs (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null default public.current_member_id()
               references public.members(id) on delete cascade,
  logged_at    timestamptz not null,
  place        text not null default '' check (char_length(place) <= 60),
  est_weight   numeric(6,2) check (est_weight is null or (est_weight > 0 and est_weight <= 9999)),
  weight_unit  text check (weight_unit in ('oz', 'lb', 'g', 'kg')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint poop_weight_unit check ((est_weight is null) = (weight_unit is null))
);
create index poop_member_time on public.poop_logs (member_id, logged_at desc);

-- ---------------------------------------------------------------------------
-- Vent Room: author-only notes. "Let It Go" never reaches the server.
-- ---------------------------------------------------------------------------
create table public.vent_notes (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null default public.current_member_id()
              references public.members(id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index vent_member_time on public.vent_notes (member_id, created_at desc);

-- updated_at upkeep + owner pinning (member_id can never be re-pointed)
create or replace function public.private_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.member_id := old.member_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger gratitude_touch before insert or update on public.gratitude_entries
  for each row execute function public.private_touch();
create trigger poop_touch before insert or update on public.poop_logs
  for each row execute function public.private_touch();

-- ---------------------------------------------------------------------------
-- Share / unshare. Copies ONLY the selected items from the caller's own entry.
-- ---------------------------------------------------------------------------
create or replace function public.gratitude_share(p_entry_id uuid, p_share1 boolean, p_share2 boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.gratitude_entries;
begin
  select * into e from public.gratitude_entries
   where id = p_entry_id and member_id = public.current_member_id();
  if not found then raise exception 'not your entry' using errcode = '42501'; end if;
  p_share1 := coalesce(p_share1, false) and btrim(e.item1) <> '';
  p_share2 := coalesce(p_share2, false) and btrim(e.item2) <> '';
  if not (p_share1 or p_share2) then
    delete from public.gratitude_shares where entry_id = e.id;
    return;
  end if;
  insert into public.gratitude_shares (entry_id, member_id, entry_date, share1, share2, text1, text2)
  values (e.id, e.member_id, e.entry_date, p_share1, p_share2,
          case when p_share1 then e.item1 end, case when p_share2 then e.item2 end)
  on conflict (entry_id) do update set
    share1 = excluded.share1, share2 = excluded.share2,
    text1 = excluded.text1, text2 = excluded.text2, entry_date = excluded.entry_date,
    shared_at = now();
end $$;

create or replace function public.gratitude_unshare(p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.gratitude_shares
   where entry_id = p_entry_id and member_id = public.current_member_id();
end $$;

-- Editing a shared entry keeps the crew copy in step with the selected items.
create or replace function public.gratitude_resync_share()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.gratitude_shares;
begin
  select * into s from public.gratitude_shares where entry_id = new.id;
  if not found then return new; end if;
  if (s.share1 and btrim(new.item1) = '' and not s.share2)
     or (s.share2 and btrim(new.item2) = '' and not s.share1)
     or (btrim(new.item1) = '' and btrim(new.item2) = '') then
    delete from public.gratitude_shares where entry_id = new.id;
  else
    update public.gratitude_shares set
      share1 = s.share1 and btrim(new.item1) <> '',
      share2 = s.share2 and btrim(new.item2) <> '',
      text1 = case when s.share1 and btrim(new.item1) <> '' then new.item1 end,
      text2 = case when s.share2 and btrim(new.item2) <> '' then new.item2 end,
      entry_date = new.entry_date
    where entry_id = new.id;
  end if;
  return new;
end $$;
create trigger gratitude_resync after update on public.gratitude_entries
  for each row execute function public.gratitude_resync_share();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.gratitude_entries enable row level security;
alter table public.gratitude_shares  enable row level security;
alter table public.poop_logs         enable row level security;
alter table public.vent_notes        enable row level security;

revoke all on public.gratitude_entries, public.gratitude_shares, public.poop_logs, public.vent_notes from anon, public;
revoke all on public.gratitude_entries, public.gratitude_shares, public.poop_logs, public.vent_notes from authenticated;

grant select, insert, delete on public.gratitude_entries to authenticated;
grant update (entry_date, item1, item2) on public.gratitude_entries to authenticated;
grant select on public.gratitude_shares to authenticated;           -- writes only via the functions
grant select, insert, delete on public.poop_logs to authenticated;
grant update (logged_at, place, est_weight, weight_unit) on public.poop_logs to authenticated;
grant select, insert, delete on public.vent_notes to authenticated;  -- no edits, no sharing

revoke all on function public.gratitude_share(uuid, boolean, boolean) from public, anon;
revoke all on function public.gratitude_unshare(uuid) from public, anon;
revoke all on function public.gratitude_resync_share() from public, anon, authenticated;
revoke all on function public.private_touch() from public, anon, authenticated;
grant execute on function public.gratitude_share(uuid, boolean, boolean) to authenticated;
grant execute on function public.gratitude_unshare(uuid) to authenticated;

-- gratitude entries: author only
create policy gratitude_own_read on public.gratitude_entries for select to authenticated
  using (member_id = (select public.current_member_id()));
create policy gratitude_own_insert on public.gratitude_entries for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy gratitude_own_update on public.gratitude_entries for update to authenticated
  using (member_id = (select public.current_member_id()))
  with check (member_id = (select public.current_member_id()));
create policy gratitude_own_delete on public.gratitude_entries for delete to authenticated
  using (member_id = (select public.current_member_id()));

-- shared gratitude: any active crew member reads
create policy gratitude_shares_read on public.gratitude_shares for select to authenticated
  using ((select public.is_member()));

-- poop log: owner only, every operation
create policy poop_own_read on public.poop_logs for select to authenticated
  using (member_id = (select public.current_member_id()));
create policy poop_own_insert on public.poop_logs for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy poop_own_update on public.poop_logs for update to authenticated
  using (member_id = (select public.current_member_id()))
  with check (member_id = (select public.current_member_id()));
create policy poop_own_delete on public.poop_logs for delete to authenticated
  using (member_id = (select public.current_member_id()));

-- vent notes: author only
create policy vent_own_read on public.vent_notes for select to authenticated
  using (member_id = (select public.current_member_id()));
create policy vent_own_insert on public.vent_notes for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy vent_own_delete on public.vent_notes for delete to authenticated
  using (member_id = (select public.current_member_id()));

-- New prefs columns follow the existing owner-only member_prefs policies.
grant insert (member_id, mute_trash_talk, last_seen_at, updated_at, poop_log_enabled, vent_room_enabled, vent_room_name),
      update (mute_trash_talk, last_seen_at, updated_at, poop_log_enabled, vent_room_enabled, vent_room_name)
  on public.member_prefs to authenticated;

-- Shared gratitude streams to other phones; private tables are never published.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.gratitude_shares;
  end if;
end $$;
