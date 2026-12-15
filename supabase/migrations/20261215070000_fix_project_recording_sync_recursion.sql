alter table public.recording_assignments
  add column if not exists removed_from_project_at timestamptz;

create or replace function public.recalculate_project_recording_progress(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_approved integer;
  v_progress integer;
begin
  select count(*)
  into v_total
  from public.project_members
  where project_id = p_project_id;

  select count(*)
  into v_approved
  from public.recording_assignments a
  join public.recording_tasks t on t.id = a.task_id
  join public.profiles p on p.id = a.artist_id
  join public.project_members pm
    on pm.project_id = p_project_id
   and pm.artist_id = p.artist_id
  where t.pj_id = p_project_id
    and t.cancelled_at is null
    and a.status = 'approved';

  v_progress := case
    when coalesce(v_total, 0) = 0 then 0
    else least(100, round((coalesce(v_approved, 0)::numeric * 100) / v_total)::integer)
  end;

  update public.projects
  set progress = v_progress,
      completed = v_progress >= 100
  where id = p_project_id
    and (progress is distinct from v_progress
      or completed is distinct from (v_progress >= 100));
end;
$$;

revoke all on function public.recalculate_project_recording_progress(uuid) from public, anon, authenticated;

create or replace function public.sync_recording_after_project_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_recording_from_project(new.id);
  return new;
end;
$$;

revoke all on function public.sync_recording_after_project_update() from public, anon, authenticated;

drop trigger if exists sync_recording_on_project_update on public.projects;
create trigger sync_recording_on_project_update
  after update of song_name, deadline on public.projects
  for each row execute function public.sync_recording_after_project_update();

do $$
declare
  v_project public.projects%rowtype;
begin
  for v_project in select * from public.projects
  loop
    perform public.sync_recording_from_project(v_project.id);
  end loop;
end;
$$;
