create or replace function public.sync_recordings_after_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_artist_ids uuid[] := array[]::uuid[];
  v_project_id uuid;
begin
  if tg_op = 'UPDATE' then
    v_artist_ids := array_append(v_artist_ids, old.artist_id);
  end if;
  v_artist_ids := array_append(v_artist_ids, new.artist_id);

  for v_project_id in
    select distinct pm.project_id
    from public.project_members pm
    where pm.artist_id = any(v_artist_ids)
  loop
    perform public.sync_recording_from_project(v_project_id);
  end loop;

  return new;
end;
$$;

revoke all on function public.sync_recordings_after_profile_change() from public, anon, authenticated;

drop trigger if exists sync_recordings_after_profile_change on public.profiles;
create trigger sync_recordings_after_profile_change
  after insert or update of artist_id, status, approval_status on public.profiles
  for each row execute function public.sync_recordings_after_profile_change();

do $$
declare
  v_project_id uuid;
begin
  for v_project_id in select id from public.projects
  loop
    perform public.sync_recording_from_project(v_project_id);
  end loop;
end;
$$;
