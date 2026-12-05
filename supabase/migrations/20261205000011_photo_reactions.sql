-- Photo reactions: 🔥 💪 👏 😂 on run photos. Additive only.
-- Crew members can see all reactions; each person adds/removes only their own.
create table public.photo_reactions (
  run_id      uuid not null references public.run_photos(run_id) on delete cascade,
  member_id   uuid not null default public.current_member_id()
              references public.members(id) on delete cascade,
  kind        text not null check (kind in ('fire', 'flex', 'clap', 'laugh')),
  created_at  timestamptz not null default now(),
  primary key (run_id, member_id, kind)
);

alter table public.photo_reactions enable row level security;
revoke all on public.photo_reactions from public, anon, authenticated;
grant select, insert, delete on public.photo_reactions to authenticated;

create policy reactions_read on public.photo_reactions for select to authenticated
  using ((select public.is_member()));
create policy reactions_own_insert on public.photo_reactions for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy reactions_own_delete on public.photo_reactions for delete to authenticated
  using (member_id = (select public.current_member_id()));
