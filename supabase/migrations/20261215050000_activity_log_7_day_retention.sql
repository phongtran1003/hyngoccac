create or replace function public.prune_activity_logs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.activity_logs
  where created_at < now() - interval '7 days';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_activity_logs() from public, anon, authenticated;

create or replace function public.prune_activity_logs_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.prune_activity_logs();
  return new;
end;
$$;

revoke all on function public.prune_activity_logs_before_insert() from public, anon, authenticated;

drop trigger if exists prune_activity_logs_before_insert on public.activity_logs;
create trigger prune_activity_logs_before_insert
  before insert on public.activity_logs
  for each row execute function public.prune_activity_logs_before_insert();

select public.prune_activity_logs();

do $$
declare
  v_job_id bigint;
begin
  begin
    create extension if not exists pg_cron;
  exception
    when insufficient_privilege then
      raise notice 'pg_cron is unavailable; activity_logs are pruned on every new insert.';
    when undefined_object then
      raise notice 'pg_cron is unavailable; activity_logs are pruned on every new insert.';
  end;

  begin
    select jobid
    into v_job_id
    from cron.job
    where jobname = 'activity_logs_7_day_retention';

    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
    end if;
  exception
    when undefined_table then
      null;
  end;

  begin
    perform cron.schedule(
      'activity_logs_7_day_retention',
      '15 0 * * *',
      'select public.prune_activity_logs();'
    );
  exception
    when undefined_table then
      raise notice 'pg_cron scheduling is unavailable; activity_logs are pruned on every new insert.';
  end;
end;
$$;
