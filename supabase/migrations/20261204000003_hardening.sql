-- Signed-in users must not be able to probe the roster through the auth hook.
revoke execute on function public.hook_before_user_created(jsonb) from authenticated, anon, public;
-- Pin search_path on trigger functions.
alter function private.runs_guard() set search_path = '';
alter function private.stamp_now() set search_path = '';
alter function private.badges_stamp() set search_path = '';
