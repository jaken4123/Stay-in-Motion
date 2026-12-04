-- Row-level security and grants. Nothing is readable without an approved,
-- active member linked to the signed-in Google account.

alter table public.club_settings  enable row level security;
alter table public.members        enable row level security;
alter table public.runs           enable row level security;
alter table public.personal_goals enable row level security;
alter table public.team_goals     enable row level security;
alter table public.badges         enable row level security;
alter table public.member_prefs   enable row level security;

-- Defense in depth: the anonymous role gets nothing at all.
revoke all on all tables    in schema public from anon;
revoke all on all functions in schema public from anon, public;
revoke all on all sequences in schema public from anon;

-- Signed-in role: explicit, minimal table privileges (RLS narrows rows further).
revoke all on all tables in schema public from authenticated;
grant select on public.club_settings, public.members, public.runs,
                public.personal_goals, public.team_goals, public.badges,
                public.member_prefs to authenticated;
grant insert, update, delete on public.runs to authenticated;
grant insert on public.personal_goals to authenticated;
grant insert (run_id, kind, wording, sender_id, recipient_id) on public.badges to authenticated;
grant insert, update on public.member_prefs to authenticated;
grant insert, update, delete on public.team_goals to authenticated;
grant update (season_start, default_team_goal_mi, strava_club_url, updated_at)
  on public.club_settings to authenticated;
-- Admin may rename / recolor / (de)activate members, never re-point user_id.
grant update (display_name, short_name, initials, color, active) on public.members to authenticated;
grant usage on all sequences in schema public to authenticated;

grant execute on function public.current_member_id()          to authenticated;
grant execute on function public.is_member()                  to authenticated;
grant execute on function public.is_admin()                   to authenticated;
grant execute on function public.claim_membership()           to authenticated;
grant execute on function public.admin_set_member_email(uuid, text) to authenticated;
grant execute on function public.admin_member_status()        to authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant usage on schema private to supabase_auth_admin';
    execute 'grant select on private.member_emails to supabase_auth_admin';
    execute 'grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin';
  end if;
end $$;

-- club_settings ------------------------------------------------------------
create policy settings_read on public.club_settings for select to authenticated
  using ((select public.is_member()));
create policy settings_admin_update on public.club_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- members ------------------------------------------------------------------
create policy members_read on public.members for select to authenticated
  using ((select public.is_member()));
create policy members_admin_update on public.members for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- runs: everyone in the club reads; only the owner writes ---------------------
create policy runs_read on public.runs for select to authenticated
  using ((select public.is_member()));
create policy runs_insert_own on public.runs for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy runs_update_own on public.runs for update to authenticated
  using (member_id = (select public.current_member_id()))
  with check (member_id = (select public.current_member_id()));
create policy runs_delete_own on public.runs for delete to authenticated
  using (member_id = (select public.current_member_id()));

-- personal goals: read all, append own ---------------------------------------
create policy goals_read on public.personal_goals for select to authenticated
  using ((select public.is_member()));
create policy goals_insert_own on public.personal_goals for insert to authenticated
  with check (member_id = (select public.current_member_id()));

-- team goals: read all, admin writes -------------------------------------------
create policy team_goals_read on public.team_goals for select to authenticated
  using ((select public.is_member()));
create policy team_goals_admin_insert on public.team_goals for insert to authenticated
  with check ((select public.is_admin()));
create policy team_goals_admin_update on public.team_goals for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy team_goals_admin_delete on public.team_goals for delete to authenticated
  using ((select public.is_admin()));

-- badges: crew reads; only the run owner sends, to an active other member -------
create policy badges_read on public.badges for select to authenticated
  using ((select public.is_member()));
create policy badges_send on public.badges for insert to authenticated
  with check (
    sender_id = (select public.current_member_id())
    and exists (select 1 from public.runs r where r.id = run_id and r.member_id = sender_id)
    and exists (select 1 from public.members m where m.id = recipient_id and m.active)
  );

-- prefs: own row only --------------------------------------------------------
create policy prefs_read_own on public.member_prefs for select to authenticated
  using (member_id = (select public.current_member_id()));
create policy prefs_insert_own on public.member_prefs for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy prefs_update_own on public.member_prefs for update to authenticated
  using (member_id = (select public.current_member_id()))
  with check (member_id = (select public.current_member_id()));

-- Realtime: changes stream to other phones (Realtime applies the same RLS).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.runs, public.badges,
      public.personal_goals, public.team_goals, public.club_settings;
  end if;
end $$;
