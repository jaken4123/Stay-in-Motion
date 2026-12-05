-- Free nightly backups: a copy of every club table, kept 14 days, inside the
-- database. Not reachable from the app (no grants to anon/authenticated), so
-- private spaces stay private. Push secrets and device endpoints are skipped.
-- Protects against accidental deletes or a bad update; it does not replace an
-- off-site backup if the whole project were lost.
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

create table if not exists backup.snapshots (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  table_name text not null,
  row_count int not null,
  rows jsonb not null
);
create index if not exists snapshots_taken_at on backup.snapshots (taken_at);
revoke all on backup.snapshots from public, anon, authenticated;

create or replace function backup.take_snapshot() returns int
language plpgsql security definer set search_path = '' as $$
declare
  t text;
  n int := 0;
  tables text[] := array[
    'members','member_prefs','runs','badges','club_settings','team_goals','personal_goals',
    'run_photos','photo_reactions','feedback','gratitude_entries','gratitude_shares',
    'poop_logs','vent_notes'];
begin
  foreach t in array tables loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format(
      'insert into backup.snapshots (table_name, row_count, rows)
       select %L, count(*), coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t, t);
    n := n + 1;
  end loop;
  delete from backup.snapshots where taken_at < now() - interval '14 days';
  return n;
end $$;
revoke all on function backup.take_snapshot() from public, anon, authenticated;

-- 3:17 AM Central (09:17 UTC), every night.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron not available; skipping schedule';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'nightly-snapshot';
  perform cron.schedule('nightly-snapshot', '17 9 * * *', 'select backup.take_snapshot()');
end $$;
