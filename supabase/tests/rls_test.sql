-- RLS + integrity tests. Run with scripts/test-db.sh against a throwaway database.
\set ON_ERROR_STOP 1
\set QUIET 1

create schema t;
grant usage on schema t to public;
create table t.results (n serial, ok boolean, name text);
grant insert, select on t.results to public;
grant usage on sequence t.results_n_seq to public;

create function t.ok(cond boolean, name text) returns void language plpgsql as $$
begin insert into t.results(ok, name) values (coalesce(cond, false), name); end $$;

-- t.throws: true if the statement raises (as the CURRENT role)
create function t.throws(stmt text, name text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
    insert into t.results(ok, name) values (false, name || ' (did not raise)');
  exception when others then
    insert into t.results(ok, name) values (true, name);
  end;
end $$;

create function t.rows(stmt text) returns bigint language plpgsql as $$
declare n bigint; begin execute stmt; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema t to public;

-- Seed auth users (as superuser, like Supabase Auth would)
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'jake@example.test',    now()),
  ('00000000-0000-0000-0000-00000000000b', 'chaz@example.test',    now()),
  ('00000000-0000-0000-0000-00000000000c', 'stephen@example.test', now()),
  ('00000000-0000-0000-0000-00000000000d', 'jordan@example.test',  now()),
  ('00000000-0000-0000-0000-0000000000ee', 'stranger@example.test', now()),
  ('00000000-0000-0000-0000-0000000000ff', 'Chaz@Example.test', null);  -- unverified
insert into private.member_emails (member_id, email)
  select id, slug || '@example.test' from public.members;

create function t.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false)
$$;

-- ===== Anonymous (a forwarded link with no sign-in) =========================
set role anon;
select t.throws('select * from public.runs', 'anon cannot read runs');
select t.throws('select * from public.badges', 'anon cannot read badges');
select t.throws('select * from public.members', 'anon cannot read members');
select t.throws('select public.claim_membership()', 'anon cannot call claim_membership');
reset role;

-- ===== Unapproved Google account ===========================================
select t.as_user('00000000-0000-0000-0000-0000000000ee');
set role authenticated;
select t.ok(public.claim_membership() is null, 'stranger cannot claim a seat');
select t.ok((select count(*) from public.members) = 0, 'stranger sees no members');
select t.ok((select count(*) from public.club_settings) = 0, 'stranger sees no settings');
select t.throws('select * from private.member_emails', 'stranger cannot read emails');
reset role;

-- ===== Jake signs in, before claiming ======================================
select t.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select t.ok((select count(*) from public.members) = 0, 'unlinked account sees nothing before claim');
select t.ok(public.claim_membership() is not null, 'jake claims his seat');
select t.ok((select count(*) from public.members) = 4, 'jake sees 4 members');
select t.throws('select * from private.member_emails', 'members cannot read raw emails');
select t.ok((select count(*) from public.admin_member_status() where email_masked like '_•••@example.test') = 4, 'admin sees masked emails only');
reset role;

-- unverified account using a roster email (different case) cannot claim
select t.as_user('00000000-0000-0000-0000-0000000000ff');
set role authenticated;
select t.ok(public.claim_membership() is null, 'unverified email cannot claim');
reset role;

-- other three claim
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated; select public.claim_membership(); reset role;
select t.as_user('00000000-0000-0000-0000-00000000000c'); set role authenticated; select public.claim_membership(); reset role;
select t.as_user('00000000-0000-0000-0000-00000000000d'); set role authenticated; select public.claim_membership(); reset role;

-- stranger tries to claim chaz's already-linked seat by... cannot: email mismatch. (covered)

-- ===== Runs ================================================================
select t.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into public.runs (id, run_date, distance_mi, duration_s, client_id)
  values ('10000000-0000-0000-0000-000000000001', date '2026-11-30', 5.25, 2700, 'c0000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.runs) = 1, 'jake logs a run');
-- double tap / retry with same client_id
insert into public.runs (run_date, distance_mi, duration_s, client_id)
  values (date '2026-11-30', 5.25, 2700, 'c0000000-0000-0000-0000-000000000001')
  on conflict (client_id) do nothing;
select t.ok((select count(*) from public.runs) = 1, 'retry with same client_id does not duplicate');
select t.throws($$insert into public.runs (run_date, distance_mi, duration_s, client_id) values (current_date + 5, 3, 1800, gen_random_uuid())$$, 'future run date rejected');
select t.throws($$insert into public.runs (run_date, distance_mi, duration_s, client_id) values (current_date, 10, 600, gen_random_uuid())$$, 'implausible pace rejected');
select t.throws($$insert into public.runs (run_date, distance_mi, duration_s, client_id) values (current_date, 0, 600, gen_random_uuid())$$, 'zero miles rejected');
select t.throws($$insert into public.runs (run_date, distance_mi, duration_s, client_id) values (current_date, -2, 600, gen_random_uuid())$$, 'negative miles rejected');
select t.throws($$insert into public.runs (member_id, run_date, distance_mi, duration_s, client_id) select id, current_date, 3, 1800, gen_random_uuid() from public.members where slug='chaz'$$, 'jake cannot log a run as chaz');
select t.throws($$update public.runs set member_id = (select id from public.members where slug='chaz') where id = '10000000-0000-0000-0000-000000000001'$$, 'run owner cannot be reassigned');
select t.ok(t.rows($$update public.runs set distance_mi = 5.5 where id = '10000000-0000-0000-0000-000000000001'$$) = 1, 'jake edits own run');
select t.ok((select count(*) from public.team_goals) = 0, 'no team goals yet');
insert into public.team_goals (week_start, goal_mi) values (date '2026-11-30', 60);
select t.ok((select goal_mi from public.team_goals) = 60, 'admin sets team goal');
reset role;

select t.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select t.ok((select count(*) from public.runs) = 1, 'chaz sees jake''s run (shared mileage)');
select t.ok(t.rows($$update public.runs set distance_mi = 1 where id = '10000000-0000-0000-0000-000000000001'$$) = 0, 'chaz cannot edit jake''s run');
select t.ok(t.rows($$delete from public.runs where id = '10000000-0000-0000-0000-000000000001'$$) = 0, 'chaz cannot delete jake''s run');
select t.throws($$insert into public.team_goals (week_start, goal_mi) values (date '2026-12-07', 10)$$, 'non-admin cannot set team goal');
select t.ok(t.rows($$update public.club_settings set default_team_goal_mi = 5$$) = 0, 'non-admin cannot change settings');
select t.ok(t.rows($$update public.members set active = false$$) = 0, 'non-admin cannot manage members');
insert into public.runs (id, run_date, distance_mi, duration_s, client_id)
  values ('20000000-0000-0000-0000-000000000001', date '2026-12-01', 3, 1700, gen_random_uuid());
reset role;

select t.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select t.ok(t.rows($$update public.runs set distance_mi = 1 where id = '20000000-0000-0000-0000-000000000001'$$) = 0, 'admin cannot rewrite someone else''s run');
select t.ok(t.rows($$delete from public.runs where id = '20000000-0000-0000-0000-000000000001'$$) = 0, 'admin cannot delete someone else''s run');
select t.throws($$update public.members set user_id = null where slug = 'chaz'$$, 'admin cannot re-point a member''s login');
select t.ok(t.rows($$update public.members set color = '#4D9EFF' where slug = 'chaz'$$) = 1, 'admin can edit member display');

-- ===== Badges ==============================================================
insert into public.badges (run_id, kind, wording, recipient_id)
  select '10000000-0000-0000-0000-000000000001', 'stay_in_motion', 'Attack Your Day', id from public.members where slug = 'chaz';
insert into public.badges (run_id, kind, wording, recipient_id)
  select '10000000-0000-0000-0000-000000000001', 'get_shit_on', 'Get Shit On 💩', id from public.members where slug = 'chaz';
select t.ok((select count(*) from public.badges) = 2, 'one run sends one of each badge');
-- retry / refresh path used by the app
insert into public.badges (run_id, kind, wording, recipient_id)
  select '10000000-0000-0000-0000-000000000001', 'stay_in_motion', 'Stay in Motion', id from public.members where slug = 'jordan'
  on conflict (run_id, kind) do nothing;
select t.ok((select count(*) from public.badges) = 2, 'badge retry does not duplicate');
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id) select '10000000-0000-0000-0000-000000000001', 'get_shit_on', 'Get Shit On 💩', id from public.members where slug='stephen'$$, 'second trash-talk badge for same run rejected');
reset role;
-- a fresh run for self-send and other-owner tests
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
insert into public.runs (id, run_date, distance_mi, duration_s, client_id)
  values ('10000000-0000-0000-0000-000000000002', date '2026-12-02', 2, 1100, gen_random_uuid());
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id) select '10000000-0000-0000-0000-000000000002', 'stay_in_motion', 'Stay in Motion', id from public.members where slug='jake'$$, 'no self-sends');
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id) select '10000000-0000-0000-0000-000000000002', 'stay_in_motion', 'You Rock', id from public.members where slug='chaz'$$, 'unknown wording rejected');
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id) select '20000000-0000-0000-0000-000000000001', 'stay_in_motion', 'Stay in Motion', id from public.members where slug='jordan'$$, 'cannot send badge for someone else''s run');
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id, sender_id) select '10000000-0000-0000-0000-000000000002', 'stay_in_motion', 'Stay in Motion', (select id from public.members where slug='jordan'), id from public.members where slug='chaz'$$, 'cannot forge sender');
select t.throws($$update public.badges set recipient_id = recipient_id$$, 'badges cannot be edited');
-- edit the run: no new badges appear
update public.runs set notes = 'edited' where id = '10000000-0000-0000-0000-000000000001';
select t.ok((select count(*) from public.badges) = 2, 'editing a run creates no badges');
reset role;

-- deactivate stephen, then badge to him is refused
update public.members set active = false where slug = 'stephen';
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id) select '10000000-0000-0000-0000-000000000002', 'stay_in_motion', 'Stay in Motion', id from public.members where slug='stephen'$$, 'cannot badge an inactive member');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000c'); set role authenticated;
select t.ok((select count(*) from public.runs) = 0, 'deactivated member loses access');
reset role;
update public.members set active = true where slug = 'stephen';

select t.as_user('00000000-0000-0000-0000-0000000000ee'); set role authenticated;
select t.ok((select count(*) from public.badges) = 0, 'stranger cannot read badges');
select t.throws($$insert into public.badges (run_id, kind, wording, recipient_id) select '10000000-0000-0000-0000-000000000002', 'stay_in_motion', 'Stay in Motion', '00000000-0000-0000-0000-000000000000'$$, 'stranger cannot send badges');
select t.throws($$insert into public.runs (run_date, distance_mi, duration_s, client_id) values (current_date, 3, 1800, gen_random_uuid())$$, 'stranger cannot log runs');
reset role;

-- received counters for chaz
select t.ok((select count(*) from public.badges b join public.members m on m.id = b.recipient_id where m.slug='chaz' and kind='stay_in_motion') = 1, 'chaz Stay in Motion counter = 1');
select t.ok((select count(*) from public.badges b join public.members m on m.id = b.recipient_id where m.slug='chaz' and kind='get_shit_on') = 1, 'chaz Get Shit On counter = 1');

-- ===== Goals & prefs ========================================================
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
insert into public.personal_goals (weekly_goal_mi, set_at) values (20, '2020-01-01');
select t.ok((select set_at > now() - interval '1 minute' from public.personal_goals), 'goal set_at cannot be backdated');
select t.throws($$insert into public.personal_goals (member_id, weekly_goal_mi) select id, 5 from public.members where slug='jake'$$, 'cannot set someone else''s goal');
insert into public.member_prefs (mute_trash_talk) values (true);
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.ok((select count(*) from public.member_prefs) = 0, 'prefs are private to their owner');
reset role;

-- ===== Private spaces: Gratitude, Poop Log, Vent Room =======================
-- Chaz writes private things
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
insert into public.gratitude_entries (id, entry_date, item1, item2) values
  ('30000000-0000-0000-0000-000000000001', current_date, 'my legs held up', 'coffee with dad');
insert into public.gratitude_entries (id, entry_date, item1) values
  ('30000000-0000-0000-0000-000000000002', current_date - 1, 'only one thing today');
select t.throws($$insert into public.gratitude_entries (entry_date, item1, item2) values (current_date, '  ', '')$$, 'gratitude needs at least one item');
insert into public.poop_logs (id, logged_at, place, est_weight, weight_unit) values
  ('40000000-0000-0000-0000-000000000001', now(), 'Mile 4 porta-potty', 1.5, 'lb');
select t.throws($$insert into public.poop_logs (logged_at, place, est_weight) values (now(), 'Home', 3)$$, 'poop weight needs a unit');
insert into public.vent_notes (id, body) values ('50000000-0000-0000-0000-000000000001', 'the treadmill ate my run');
update public.member_prefs set poop_log_enabled = true, vent_room_enabled = true, vent_room_name = 'Daniel''s Drawer';
select t.ok((select count(*) from public.gratitude_entries) = 2, 'owner reads own gratitude');
select t.ok((select count(*) from public.poop_logs) = 1, 'owner reads own poop log');
select t.ok((select count(*) from public.vent_notes) = 1, 'owner reads own vent notes');
select t.ok((select vent_room_name from public.member_prefs) = 'Daniel''s Drawer', 'owner sets vent room nickname');
-- share only item 2 of entry 1
select public.gratitude_share('30000000-0000-0000-0000-000000000001', false, true);
select t.ok((select text1 is null and text2 = 'coffee with dad' from public.gratitude_shares where entry_id = '30000000-0000-0000-0000-000000000001'), 'share copies only the selected item');
select t.throws($$insert into public.gratitude_shares (entry_id, member_id, entry_date, share1, share2, text1) select '30000000-0000-0000-0000-000000000002', member_id, current_date, true, false, 'x' from public.gratitude_entries limit 1$$, 'cannot write shares directly');
select t.throws($$update public.poop_logs set member_id = (select id from public.members where slug='jake')$$, 'cannot re-point a poop entry to someone else');
reset role;

-- Jake (another crew member) sees none of it, except the one shared item
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.ok((select count(*) from public.gratitude_entries) = 0, 'crew cannot read others'' gratitude');
select t.ok((select count(*) from public.poop_logs) = 0, 'crew cannot read others'' poop log');
select t.ok((select count(*) from public.vent_notes) = 0, 'crew cannot read others'' vent notes');
select t.ok((select count(*) from public.member_prefs) = 0, 'crew cannot see whether poop log / vent room is on');
select t.ok((select count(*) from public.gratitude_shares) = 1 and (select text1 is null from public.gratitude_shares), 'crew sees only the shared item');
select t.ok(t.rows($$update public.gratitude_entries set item1 = 'hacked'$$) = 0, 'crew cannot edit others'' gratitude');
select t.ok(t.rows($$delete from public.poop_logs$$) = 0, 'crew cannot delete others'' poop log');
select t.ok(t.rows($$delete from public.vent_notes$$) = 0, 'crew cannot delete others'' vent notes');
select t.throws($$select public.gratitude_share('30000000-0000-0000-0000-000000000002', true, true)$$, 'crew cannot share someone else''s entry');
select public.gratitude_unshare('30000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.gratitude_shares) = 1, 'crew cannot unshare someone else''s entry');
select t.ok((select count(*) from public.gratitude_entries where id = '30000000-0000-0000-0000-000000000001') = 0, 'guessing an entry id reveals nothing');
select t.throws($$insert into public.vent_notes (member_id, body) select id, 'framed' from public.members where slug='chaz'$$, 'cannot write into someone else''s vent room');
reset role;

-- Stranger and anonymous see nothing
select t.as_user('00000000-0000-0000-0000-0000000000ee'); set role authenticated;
select t.ok((select count(*) from public.gratitude_shares) = 0, 'stranger cannot read shared gratitude');
select t.ok((select count(*) from public.poop_logs) + (select count(*) from public.vent_notes) + (select count(*) from public.gratitude_entries) = 0, 'stranger reads no private data');
select t.throws($$insert into public.vent_notes (body) values ('hi')$$, 'stranger cannot write a vent note');
reset role;
set role anon;
select t.throws('select * from public.gratitude_shares', 'anon cannot read shared gratitude');
select t.throws('select * from public.vent_notes', 'anon cannot read vent notes');
select t.throws('select * from public.poop_logs', 'anon cannot read poop log');
reset role;

-- Owner edits, unshares, deletes; turning features off keeps history
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
update public.gratitude_entries set item2 = 'coffee with mom' where id = '30000000-0000-0000-0000-000000000001';
select t.ok((select text2 from public.gratitude_shares where entry_id = '30000000-0000-0000-0000-000000000001') = 'coffee with mom', 'editing a shared entry updates the shared copy');
update public.gratitude_entries set item2 = '' where id = '30000000-0000-0000-0000-000000000001';
select t.ok((select count(*) from public.gratitude_shares) = 0, 'clearing the only shared item unshares it');
select public.gratitude_share('30000000-0000-0000-0000-000000000001', true, false);
select public.gratitude_unshare('30000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.gratitude_shares) = 0, 'owner can unshare');
update public.member_prefs set poop_log_enabled = false, vent_room_enabled = false;
select t.ok((select count(*) from public.poop_logs) = 1 and (select count(*) from public.vent_notes) = 1, 'turning features off keeps history');
delete from public.vent_notes where id = '50000000-0000-0000-0000-000000000001';
select t.ok((select count(*) from public.vent_notes) = 0, 'owner can delete a vent note');
select public.gratitude_share('30000000-0000-0000-0000-000000000002', true, false);
delete from public.gratitude_entries where id = '30000000-0000-0000-0000-000000000002';
select t.ok((select count(*) from public.gratitude_shares) = 0, 'deleting an entry removes its share');
reset role;

-- ===== Run Camera Roll ======================================================
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
insert into public.runs (id, run_date, distance_mi, duration_s, client_id)
  values ('60000000-0000-0000-0000-000000000001', current_date - 20, 4, 2400, gen_random_uuid());  -- backdated run
create temp table if not exists t_me (id uuid);
grant all on t_me to public;
delete from t_me; insert into t_me select public.current_member_id();
insert into storage.objects (bucket_id, name) values ('run-photos', (select id from t_me)::text || '/60000000-0000-0000-0000-000000000001-abc123.jpg');
select t.ok((select count(*) from storage.objects where bucket_id = 'run-photos') = 1, 'owner uploads into own photo folder');
insert into public.run_photos (run_id, path, width, height)
  values ('60000000-0000-0000-0000-000000000001', (select id from t_me)::text || '/60000000-0000-0000-0000-000000000001-abc123.jpg', 1200, 900);
select t.ok((select count(*) from public.run_photos) = 1, 'owner attaches a photo to a backdated run');
select t.ok((select r.run_date from public.run_photos p join public.runs r on r.id = p.run_id) = current_date - 20, 'photo sorts by its run date, not upload date');
select t.throws($$insert into public.run_photos (run_id, path, width, height) values ('60000000-0000-0000-0000-000000000001', (select id from t_me)::text || '/60000000-0000-0000-0000-000000000001-zzz999.jpg', 10, 10)$$, 'only one photo per run');
select t.throws($$insert into public.run_photos (run_id, path, width, height) values ('20000000-0000-0000-0000-000000000001', (select id from t_me)::text || '/20000000-0000-0000-0000-000000000001-abc123.jpg', 10, 10)$$, 'cannot attach a photo to someone else''s run');
select t.throws($$insert into storage.objects (bucket_id, name) values ('run-photos', (select id::text from public.members where slug='chaz') || '/x-abc123.jpg')$$, 'cannot upload into another runner''s folder');
update public.run_photos set path = (select id from t_me)::text || '/60000000-0000-0000-0000-000000000001-new456.jpg' where run_id = '60000000-0000-0000-0000-000000000001';
select t.ok((select path like '%-new456.jpg' from public.run_photos), 'owner replaces the photo');
select t.throws($$update public.run_photos set path = 'x/y-abc123.jpg' where run_id = '60000000-0000-0000-0000-000000000001'$$, 'photo path must stay in owner''s folder');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select t.ok((select count(*) from public.run_photos) = 1, 'crew member can view the photo');
select t.ok((select count(*) from storage.objects where bucket_id = 'run-photos') = 1, 'crew member can open the photo file');
select t.ok(t.rows($$update public.run_photos set width = 5$$) = 0, 'crew member cannot replace someone else''s photo');
select t.ok(t.rows($$delete from public.run_photos$$) = 0, 'crew member cannot delete someone else''s photo');
select t.ok(t.rows($$delete from storage.objects where bucket_id = 'run-photos'$$) = 0, 'crew member cannot delete someone else''s photo file');
reset role;
select t.as_user('00000000-0000-0000-0000-0000000000ee'); set role authenticated;
select t.ok((select count(*) from public.run_photos) = 0, 'stranger sees no photos');
select t.ok((select count(*) from storage.objects where bucket_id = 'run-photos') = 0, 'stranger cannot open photo files');
reset role;
set role anon;
select t.throws('select * from public.run_photos', 'anon cannot list photos');
select t.ok((select count(*) from storage.objects) = 0, 'anon cannot open photo files');
reset role;
select t.ok((select not public from storage.buckets where id = 'run-photos'), 'photo bucket is private');
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.ok(t.rows($$delete from storage.objects where bucket_id = 'run-photos'$$) = 1, 'owner deletes own photo file');
delete from public.runs where id = '60000000-0000-0000-0000-000000000001';
select t.ok((select count(*) from public.run_photos) = 0, 'deleting the run removes its photo');
reset role;

-- ===== Morning Boost ========================================================
create temp table t_tz as
  select (select name from pg_timezone_names where name like 'Etc/GMT%' and extract(hour from now() at time zone name) = 7 limit 1) as at7,
         (select name from pg_timezone_names where name like 'Etc/GMT%' and extract(hour from now() at time zone name) = 12 limit 1) as at12;
grant select on t_tz to public;
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
insert into public.member_prefs (member_id) values (public.current_member_id()) on conflict (member_id) do nothing;
select t.ok((select not morning_boost_enabled from public.member_prefs), 'Morning Boost is off by default');
insert into public.push_subscriptions (endpoint, p256dh, auth, time_zone)
  values ('https://web.push.apple.com/QK-jake-phone', repeat('B', 87), repeat('a', 22), (select at7 from t_tz));
insert into public.push_subscriptions (endpoint, p256dh, auth, time_zone)
  values ('https://fcm.googleapis.com/fcm/send/jake-laptop', repeat('B', 87), repeat('a', 22), (select at12 from t_tz));
select t.ok((select count(*) from public.push_subscriptions) = 2, 'owner saves device subscriptions');
select t.throws($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://evil.example/hook', repeat('B', 87), repeat('a', 22))$$, 'unknown push servers are rejected');
select t.throws($$insert into public.push_subscriptions (endpoint, p256dh, auth, time_zone) values ('https://web.push.apple.com/x2', repeat('B', 87), repeat('a', 22), 'Mars/Olympus')$$, 'bad time zone is rejected');
select t.throws($$update public.push_subscriptions set last_sent_on = current_date$$, 'phone cannot fake its sent date');
select t.throws('select * from public.push_config', 'members cannot read server push keys');
select t.ok(public.push_public_key() is null, 'public key readable by members (not generated yet)');
select t.throws('select * from public.boost_claim_due()', 'members cannot trigger sends');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select t.ok((select count(*) from public.push_subscriptions) = 0, 'other runners cannot see your devices');
select t.ok(t.rows($$delete from public.push_subscriptions$$) = 0, 'other runners cannot remove your devices');
reset role;
set role anon;
select t.throws('select public.push_public_key()', 'anon cannot get the push key');
select t.throws('select * from public.push_subscriptions', 'anon cannot read subscriptions');
reset role;
-- The scheduler (server) side
select t.ok((select count(*) from public.boost_claim_due()) = 0, 'nothing sent while Morning Boost is off');
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
update public.member_prefs set morning_boost_enabled = true;
reset role;
select t.ok((select array_agg(endpoint) from public.boost_claim_due()) = array['https://web.push.apple.com/QK-jake-phone'], 'only the device where it is 7am is due');
select t.ok((select count(*) from public.boost_claim_due()) = 0, 'no duplicate boost the same morning');
update public.push_subscriptions set last_sent_on = current_date - 1 where endpoint like '%jake-phone';
update public.members set active = false where slug = 'jake';
select t.ok((select count(*) from public.boost_claim_due()) = 0, 'deactivated members get no boosts');
update public.members set active = true where slug = 'jake';
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
update public.member_prefs set morning_boost_enabled = false;
reset role;
select t.ok((select count(*) from public.boost_claim_due()) = 0, 'turning Morning Boost off stops boosts');

-- ===== Feedback ==============================================================
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
insert into public.feedback (kind, body) values ('idea', 'Add a shoe mileage tracker');
insert into public.feedback (kind, body, status, admin_note) values ('bug', 'Chart cuts off', 'done', 'sneaky');
select t.ok((select count(*) from public.feedback) = 2, 'member sends feedback');
select t.ok((select bool_and(status = 'new' and admin_note is null) from public.feedback), 'members cannot pre-mark their own request');
select t.throws($$insert into public.feedback (body) values ('   ')$$, 'empty feedback rejected');
select t.throws($$insert into public.feedback (kind, body) values ('spam', 'x')$$, 'unknown feedback type rejected');
select t.ok(t.rows($$update public.feedback set status = 'done'$$) = 0, 'members cannot change status');
select t.throws($$update public.feedback set body = 'edited'$$, 'members cannot rewrite sent feedback');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000d'); set role authenticated;
insert into public.feedback (body) values ('Jordan idea');
select t.ok((select count(*) from public.feedback) = 1, 'other members only see their own requests');
select t.ok(t.rows($$delete from public.feedback where body = 'Add a shoe mileage tracker'$$) = 0, 'cannot delete someone else''s request');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.ok((select count(*) from public.feedback) = 3, 'admin sees every request');
select t.ok(t.rows($$update public.feedback set status = 'planned', admin_note = 'On it' where body = 'Add a shoe mileage tracker'$$) = 1, 'admin sets status + note');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select t.ok((select status = 'planned' and admin_note = 'On it' from public.feedback where kind = 'idea'), 'author sees the admin''s status and note');
select t.ok(t.rows($$delete from public.feedback where kind = 'bug'$$) = 1, 'author can withdraw a request');
reset role;
select t.as_user('00000000-0000-0000-0000-0000000000ee'); set role authenticated;
select t.ok((select count(*) from public.feedback) = 0, 'stranger sees no feedback');
select t.throws($$insert into public.feedback (body) values ('hi')$$, 'stranger cannot send feedback');
reset role;
set role anon;
select t.throws('select * from public.feedback', 'anon cannot read feedback');
reset role;

-- ===== Photo reactions ======================================================
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
insert into public.runs (id, run_date, distance_mi, duration_s, client_id)
  values ('70000000-0000-0000-0000-000000000001', current_date - 2, 3, 1800, gen_random_uuid());
delete from t_me; insert into t_me select public.current_member_id();
insert into public.run_photos (run_id, path, width, height)
  values ('70000000-0000-0000-0000-000000000001', (select id from t_me)::text || '/70000000-0000-0000-0000-000000000001-rx1234.jpg', 100, 100);
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
insert into public.photo_reactions (run_id, kind) values ('70000000-0000-0000-0000-000000000001', 'fire');
insert into public.photo_reactions (run_id, kind) values ('70000000-0000-0000-0000-000000000001', 'laugh');
select t.ok((select count(*) from public.photo_reactions) = 2, 'crew member reacts to a photo');
select t.throws($$insert into public.photo_reactions (run_id, kind) values ('70000000-0000-0000-0000-000000000001', 'fire')$$, 'same reaction twice is rejected');
select t.throws($$insert into public.photo_reactions (run_id, kind) values ('70000000-0000-0000-0000-000000000001', 'thumbsdown')$$, 'unknown reaction rejected');
select t.throws($$insert into public.photo_reactions (run_id, member_id, kind) select '70000000-0000-0000-0000-000000000001', id, 'clap' from public.members where slug = 'jordan'$$, 'cannot react as someone else');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.ok((select count(*) from public.photo_reactions) = 2, 'photo owner sees reactions');
select t.ok(t.rows($$delete from public.photo_reactions$$) = 0, 'cannot remove someone else''s reaction');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select t.ok(t.rows($$delete from public.photo_reactions where kind = 'laugh'$$) = 1, 'member removes own reaction');
reset role;
select t.as_user('00000000-0000-0000-0000-0000000000ee'); set role authenticated;
select t.ok((select count(*) from public.photo_reactions) = 0, 'stranger sees no reactions');
reset role;
set role anon;
select t.throws('select * from public.photo_reactions', 'anon cannot read reactions');
reset role;
select t.as_user('00000000-0000-0000-0000-00000000000a'); set role authenticated;
delete from public.runs where id = '70000000-0000-0000-0000-000000000001';
reset role;
select t.ok((select count(*) from public.photo_reactions) = 0, 'deleting the run clears its reactions');

-- ===== Hook =================================================================
select t.ok(public.hook_before_user_created('{"user":{"email":"Jordan@Example.test"}}') = '{}'::jsonb, 'hook allows roster email');
select t.ok(public.hook_before_user_created('{"user":{"email":"x@example.test"}}') ? 'error', 'hook blocks other emails');

-- ===== Nightly snapshots ======================================================
select t.ok(backup.take_snapshot() = 14, 'snapshot copies all 14 club tables');
select t.ok((select row_count from backup.snapshots where table_name = 'runs' order by id desc limit 1) = (select count(*) from public.runs), 'snapshot row count matches runs');
select t.ok(not exists (select 1 from backup.snapshots where table_name in ('push_config','push_subscriptions')), 'snapshot skips push secrets');
insert into backup.snapshots (taken_at, table_name, row_count, rows) values (now() - interval '20 days', 'runs', 0, '[]');
select backup.take_snapshot();
select t.ok(not exists (select 1 from backup.snapshots where taken_at < now() - interval '14 days'), 'snapshots older than 14 days are pruned');
set role authenticated;
select t.throws('select * from backup.snapshots', 'members cannot read snapshots');
select t.throws('select backup.take_snapshot()', 'members cannot run snapshots');
reset role;
set role anon;
select t.throws('select * from backup.snapshots', 'anon cannot read snapshots');
reset role;

\set QUIET 0
select n, case when ok then 'PASS' else 'FAIL' end as result, name from t.results order by n;
-- ===== Strava import =========================================================
select t.ok(public.strava_take_state('nope') is null, 'unknown strava state is rejected');
do $$ declare m uuid := (select id from public.members order by rotation_slot limit 1); n text; begin
  n := public.strava_new_state(m);
  perform t.ok(public.strava_take_state(n) = m, 'strava state maps back to its member');
  perform t.ok(public.strava_take_state(n) is null, 'strava state is single-use');
  perform public.strava_save(m, 42, 'a', 'r', now() + interval '6 hours', 'read,activity:read');
  perform t.ok((select athlete_id from public.strava_get(m)) = 42, 'strava connection saved');
end $$;
set role authenticated;
select t.throws('select * from private.strava_connections', 'members cannot read strava tokens');
select t.throws($q$select * from public.strava_get('00000000-0000-0000-0000-000000000000')$q$, 'members cannot call strava_get');
select t.throws($q$select public.strava_new_state('00000000-0000-0000-0000-000000000000')$q$, 'members cannot mint strava state');
reset role;
set role anon;
select t.throws('select public.strava_connected()', 'anon cannot ask strava status');
reset role;
do $$ begin perform public.strava_forget((select id from public.members order by rotation_slot limit 1)); end $$;
select t.ok(not exists (select 1 from private.strava_connections), 'strava disconnect removes tokens');

-- ===== Strava auto-sync =======================================================
do $$ declare m uuid := (select id from public.members order by rotation_slot limit 1); r1 uuid; r2 uuid; d date := (now() at time zone 'America/Chicago')::date - 1; begin
  perform public.strava_save(m, 777, 'a', 'r', now() + interval '6 hours', 'read,activity:read_all');
  perform t.ok((select auto_log from public.strava_auto_status(m)) = false, 'auto-log is off until the member turns it on');
  perform public.strava_set_auto(m, true);
  perform t.ok((select auto_log and auto_since is not null from public.strava_auto_status(m)), 'turning auto-log on records when');
  perform t.ok((select member_id from public.strava_by_athlete(777)) = m, 'webhook owner maps to the member');
  r1 := public.strava_import_run(m, 9001, d, 5.123, 2700, 'Morning Run');
  perform t.ok(r1 is not null and (select distance_mi from public.runs where id = r1) = 5.12, 'strava run becomes a club run');
  perform t.ok(public.strava_import_run(m, 9001, d, 5.12, 2700, 'again') is null, 'same activity never imports twice');
  perform t.ok(public.strava_import_run(m, 9002, d, 5.14, 2650, 'dupe') is null, 'look-alike of an existing run is skipped');
  perform t.ok(public.strava_import_run(m, 9003, d, 3, 100, 'too fast') is null, 'implausible pace is skipped');
  perform t.ok(public.strava_update_import(9001, d, 6.2, 3200, 'edited'), 'strava edit applies');
  perform t.ok((select distance_mi from public.runs where id = r1) = 6.2, 'strava edits follow');
  perform t.ok(public.strava_delete_import(9001), 'strava delete applies');
  perform t.ok(not exists (select 1 from public.runs where id = r1), 'strava delete removes the club run');
  perform t.ok(9001 not in (select public.strava_imported_ids(m)), 'mapping goes with the run');
  perform public.strava_set_auto(m, false);
  perform t.ok((select not auto_log and auto_since is null from public.strava_auto_status(m)), 'auto-log can be turned off');
  perform public.strava_forget_athlete(777);
end $$;
set role authenticated;
select t.throws($q$select public.strava_import_run('00000000-0000-0000-0000-000000000000', 1, current_date, 1, 600, 'x')$q$, 'members cannot import for anyone');
select t.throws('select * from public.strava_config_get()', 'members cannot read the webhook token');
select t.throws($q$select public.strava_set_auto('00000000-0000-0000-0000-000000000000', true)$q$, 'members cannot flip auto-log directly');
reset role;

select n, name as failed_test from t.results where not ok order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
do $$ begin
  if exists (select 1 from t.results where not ok) then raise exception 'RLS tests failed'; end if;
end $$;
