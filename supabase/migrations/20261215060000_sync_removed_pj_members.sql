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

create or replace function public.sync_recording_from_project(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
  v_task_id uuid;
  v_creator uuid;
begin
  select * into v_project
  from public.projects
  where id = p_project_id;
  if not found then
    return;
  end if;

  v_creator := v_project.created_by;
  if v_creator is null then
    select p.id into v_creator
    from public.profiles p
    where p.role = 'admin'
      and p.status = 'active'
      and p.approval_status = 'approved'
    order by p.joined_at asc
    limit 1;
  end if;
  if v_creator is null then
    perform public.recalculate_project_recording_progress(p_project_id);
    return;
  end if;

  select id into v_task_id
  from public.recording_tasks
  where pj_id = p_project_id
    and cancelled_at is null
  order by created_at asc
  limit 1
  for update;

  if v_task_id is null then
    insert into public.recording_tasks (
      pj_id, song_name, description, deadline, created_by
    ) values (
      p_project_id,
      v_project.song_name,
      'Được đồng bộ từ Quản lý PJ',
      v_project.deadline::timestamptz,
      v_creator
    ) returning id into v_task_id;
  else
    update public.recording_tasks
    set song_name = v_project.song_name,
        deadline = v_project.deadline::timestamptz,
        cancelled_at = null
    where id = v_task_id;
  end if;

  insert into public.recording_assignments (
    task_id, artist_id, role_in_song, status, assigned_by
  )
  select v_task_id, p.id, 'Thành viên tham gia PJ', 'assigned', v_creator
  from public.project_members pm
  join public.profiles p on p.artist_id = pm.artist_id
  where pm.project_id = p_project_id
    and p.status = 'active'
    and p.approval_status = 'approved'
  on conflict (task_id, artist_id) do update
  set removed_from_project_at = null;

  update public.recording_assignments a
  set removed_from_project_at = coalesce(a.removed_from_project_at, now())
  where a.task_id = v_task_id
    and not exists (
      select 1
      from public.project_members pm
      join public.profiles p on p.artist_id = pm.artist_id
      where pm.project_id = p_project_id
        and p.id = a.artist_id
    );

  perform public.recalculate_project_recording_progress(p_project_id);
end;
$$;

create or replace function public.list_my_recordings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'task_id', t.id,
      'pj_id', t.pj_id,
      'song_name', t.song_name,
      'cover_url', t.cover_url,
      'description', t.description,
      'reference_link', t.reference_link,
      'beat_link', t.beat_link,
      'deadline', t.deadline,
      'role_in_song', a.role_in_song,
      'recording_section', a.recording_section,
      'instruction', a.instruction,
      'status', a.status,
      'assigned_at', a.assigned_at,
      'updated_at', a.updated_at,
      'submissions', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'version', s.version,
            'audio_url', s.audio_url,
            'note', s.note,
            'status', s.status,
            'submitted_at', s.submitted_at,
            'reviewed_by', s.reviewed_by,
            'reviewed_at', s.reviewed_at,
            'rejection_reason', (
              select r.rejection_reason
              from public.voice_reviews r
              where r.submission_id = s.id
              order by r.created_at desc
              limit 1
            )
          ) order by s.version desc
        )
        from public.voice_submissions s
        where s.assignment_id = a.id
      ), '[]'::jsonb)
    ) order by coalesce(t.deadline, 'infinity'::timestamptz), t.song_name
  ), '[]'::jsonb)
  from public.recording_assignments a
  join public.recording_tasks t on t.id = a.task_id
  where a.artist_id = (select auth.uid())
    and a.removed_from_project_at is null
    and t.cancelled_at is null;
$$;

revoke all on function public.sync_recording_from_project(uuid) from public, anon;
revoke all on function public.list_my_recordings() from public, anon;
grant execute on function public.list_my_recordings() to authenticated;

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
