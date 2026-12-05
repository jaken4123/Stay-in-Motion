-- Morning Boost schedule: every 15 minutes the database asks the sender to
-- deliver any boosts that are due (local 7 o'clock hour, not yet sent today).
-- Uses Supabase's free pg_cron + pg_net. The token is read from the
-- server-only push_config table at run time, so it never appears anywhere else.
-- Skipped automatically on plain Postgres (local tests).
do $outer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron/pg_net not available; skipping schedule';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  perform cron.unschedule(jobid) from cron.job where jobname = 'morning-boost';
  perform cron.schedule('morning-boost', '*/15 * * * *', $job$
    select net.http_post(
      url := 'https://jfvhkjrgsumcvckjmrnt.supabase.co/functions/v1/morning-boost',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-boost-token', (select cron_token from public.push_config)),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000)
  $job$);
end
$outer$;
