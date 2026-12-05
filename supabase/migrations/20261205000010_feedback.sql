-- Feedback / feature requests. Additive only.
-- A member sees only their own requests; the club admin sees all of them and
-- sets the status. No notifications, no public list.

create table public.feedback (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null default public.current_member_id()
              references public.members(id) on delete cascade,
  kind        text not null default 'idea' check (kind in ('idea', 'bug', 'other')),
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  status      text not null default 'new' check (status in ('new', 'planned', 'done', 'declined')),
  admin_note  text check (admin_note is null or char_length(admin_note) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index feedback_member on public.feedback (member_id, created_at desc);

create or replace function public.feedback_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'new';          -- members can't self-mark a request as planned/done
    new.admin_note := null;
  else
    new.member_id := old.member_id;
    new.kind := old.kind;
    new.body := old.body;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger feedback_guard before insert or update on public.feedback
  for each row execute function public.feedback_guard();

alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
grant select, insert, delete on public.feedback to authenticated;
grant update (status, admin_note) on public.feedback to authenticated;
revoke all on function public.feedback_guard() from public, anon, authenticated;

create policy feedback_read on public.feedback for select to authenticated
  using (member_id = (select public.current_member_id()) or (select public.is_admin()));
create policy feedback_insert on public.feedback for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy feedback_admin_update on public.feedback for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
-- authors can withdraw their own request; the admin can clear any
create policy feedback_delete on public.feedback for delete to authenticated
  using (member_id = (select public.current_member_id()) or (select public.is_admin()));
