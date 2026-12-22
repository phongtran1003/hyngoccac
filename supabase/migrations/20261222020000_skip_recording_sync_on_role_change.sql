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
    if old.artist_id is not distinct from new.artist_id
      and old.status is not distinct from new.status
      and old.approval_status is not distinct from new.approval_status then
      return new;
    end if;
  end if;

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

notify pgrst, 'reload schema';
