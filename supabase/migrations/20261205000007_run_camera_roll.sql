-- Run Camera Roll: one photo per run, in a PRIVATE storage bucket.
-- Additive only. Photos are re-encoded on the phone before upload, which drops
-- all EXIF data (including GPS location). The bucket is never public: images
-- are reached only through short-lived signed links handed to signed-in,
-- active club members. Only the runner who owns the run can add, replace or
-- delete its photo.

-- ---------------------------------------------------------------------------
-- Private bucket (JPEG only, 5 MB cap; the app sends ~300 KB files)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('run-photos', 'run-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false;

-- ---------------------------------------------------------------------------
-- One row per photographed run
-- ---------------------------------------------------------------------------
create table public.run_photos (
  run_id      uuid primary key references public.runs(id) on delete cascade,
  member_id   uuid not null default public.current_member_id()
              references public.members(id) on delete cascade,
  path        text not null unique,
  width       integer not null check (width between 1 and 4096),
  height      integer not null check (height between 1 and 4096),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- files live in the owner's own folder: <member_id>/<run_id>-<random>.jpg
  constraint run_photo_path check (path ~ ('^' || member_id::text || '/' || run_id::text || '-[A-Za-z0-9]{6,32}\.jpg$'))
);
create index run_photos_member on public.run_photos (member_id);

create or replace function public.run_photo_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.member_id := old.member_id;
    new.run_id := old.run_id;
    new.created_at := old.created_at;
  end if;
  -- the photo must belong to one of the uploader's own runs
  if not exists (select 1 from public.runs r where r.id = new.run_id and r.member_id = new.member_id) then
    raise exception 'not your run' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger run_photo_guard before insert or update on public.run_photos
  for each row execute function public.run_photo_guard();

alter table public.run_photos enable row level security;
revoke all on public.run_photos from anon, public, authenticated;
grant select, insert, delete on public.run_photos to authenticated;
grant update (path, width, height) on public.run_photos to authenticated;
revoke all on function public.run_photo_guard() from public, anon, authenticated;

create policy run_photos_read on public.run_photos for select to authenticated
  using ((select public.is_member()));
create policy run_photos_own_insert on public.run_photos for insert to authenticated
  with check (member_id = (select public.current_member_id()));
create policy run_photos_own_update on public.run_photos for update to authenticated
  using (member_id = (select public.current_member_id()))
  with check (member_id = (select public.current_member_id()));
create policy run_photos_own_delete on public.run_photos for delete to authenticated
  using (member_id = (select public.current_member_id()));

-- ---------------------------------------------------------------------------
-- Storage access for the bucket: members read, owner writes own folder only
-- ---------------------------------------------------------------------------
create policy run_photos_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'run-photos' and (select public.is_member()));
create policy run_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'run-photos'
              and (storage.foldername(name))[1] = (select public.current_member_id())::text);
create policy run_photos_obj_update on storage.objects for update to authenticated
  using (bucket_id = 'run-photos'
         and (storage.foldername(name))[1] = (select public.current_member_id())::text)
  with check (bucket_id = 'run-photos'
              and (storage.foldername(name))[1] = (select public.current_member_id())::text);
create policy run_photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'run-photos'
         and (storage.foldername(name))[1] = (select public.current_member_id())::text);

-- New photos show up on the crew's phones without a refresh.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.run_photos;
  end if;
end $$;
