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
  select
    v_task_id,
    p.id,
    'Thành viên tham gia PJ',
    'assigned',
    v_creator
  from public.project_members pm
  join public.profiles p on p.artist_id = pm.artist_id
  where pm.project_id = p_project_id
    and p.status = 'active'
    and p.approval_status = 'approved'
  on conflict (task_id, artist_id) do nothing;

  delete from public.recording_assignments a
  where a.task_id = v_task_id
    and not exists (
      select 1
      from public.project_members pm
      join public.profiles p on p.artist_id = pm.artist_id
      where pm.project_id = p_project_id
        and p.id = a.artist_id
    )
    and not exists (
      select 1
      from public.voice_submissions s
      where s.assignment_id = a.id
    );

  perform public.recalculate_project_recording_progress(p_project_id);
end;
$$;

create or replace function public.approve_recording(p_submission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_submission public.voice_submissions%rowtype;
  v_assignment public.recording_assignments%rowtype;
  v_project_id uuid;
begin
  if not public.is_recording_reviewer() then
    raise exception 'Only an active Admin or QTV can review recordings.';
  end if;

  select s.* into v_submission
  from public.voice_submissions s
  where s.id = p_submission_id
  for update;
  if not found then raise exception 'Voice submission not found.'; end if;

  select a.* into v_assignment
  from public.recording_assignments a
  where a.id = v_submission.assignment_id
  for update;
  if v_assignment.artist_id = (select auth.uid()) then
    raise exception 'You cannot approve your own recording.';
  end if;
  if v_submission.status <> 'pending_review' then
    raise exception 'This submission is no longer awaiting review.';
  end if;

  update public.voice_submissions
  set status = 'approved',
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = p_submission_id;

  insert into public.voice_reviews (submission_id, reviewer_id, decision)
  values (p_submission_id, (select auth.uid()), 'approved');

  update public.recording_assignments
  set status = 'approved'
  where id = v_submission.assignment_id;

  select t.pj_id
  into v_project_id
  from public.recording_assignments a
  join public.recording_tasks t on t.id = a.task_id
  where a.id = v_submission.assignment_id;

  if v_project_id is not null then
    perform public.recalculate_project_recording_progress(v_project_id);
  end if;
end;
$$;

create or replace function public.reject_recording(p_submission_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_submission public.voice_submissions%rowtype;
  v_assignment public.recording_assignments%rowtype;
  v_project_id uuid;
  v_reason text := nullif(trim(p_reason), '');
begin
  if not public.is_recording_reviewer() then
    raise exception 'Only an active Admin or QTV can review recordings.';
  end if;
  if v_reason is null then
    raise exception 'A rejection reason is required.';
  end if;
  if length(v_reason) > 1000 then
    raise exception 'The rejection reason cannot exceed 1000 characters.';
  end if;

  select s.* into v_submission
  from public.voice_submissions s
  where s.id = p_submission_id
  for update;
  if not found then raise exception 'Voice submission not found.'; end if;

  select a.* into v_assignment
  from public.recording_assignments a
  where a.id = v_submission.assignment_id
  for update;
  if v_assignment.artist_id = (select auth.uid()) then
    raise exception 'You cannot reject your own recording.';
  end if;
  if v_submission.status <> 'pending_review' then
    raise exception 'This submission is no longer awaiting review.';
  end if;

  update public.voice_submissions
  set status = 'rejected',
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = p_submission_id;

  insert into public.voice_reviews (submission_id, reviewer_id, decision, rejection_reason)
  values (p_submission_id, (select auth.uid()), 'rejected', v_reason);

  update public.recording_assignments
  set status = 'rejected'
  where id = v_submission.assignment_id;

  select t.pj_id
  into v_project_id
  from public.recording_assignments a
  join public.recording_tasks t on t.id = a.task_id
  where a.id = v_submission.assignment_id;

  if v_project_id is not null then
    perform public.recalculate_project_recording_progress(v_project_id);
  end if;
end;
$$;

revoke all on function public.recalculate_project_recording_progress(uuid) from public, anon;
grant execute on function public.recalculate_project_recording_progress(uuid) to authenticated;

create or replace function public.update_project(
  p_project_id uuid,
  p_song_name text,
  p_start_date date,
  p_deadline date,
  p_progress integer,
  p_completed boolean,
  p_member_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_house_permission('projects', 'edit') then
    raise exception 'You are not authorized to edit projects.';
  end if;
  if not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'This project no longer exists.';
  end if;
  if nullif(trim(p_song_name), '') is null then
    raise exception 'Song name is required.';
  end if;
  if p_start_date is null or p_deadline is null then
    raise exception 'Start date and deadline are required.';
  end if;
  if p_deadline < p_start_date then
    raise exception 'Deadline cannot be earlier than the start date.';
  end if;
  if p_member_ids is null or cardinality(p_member_ids) = 0 then
    raise exception 'Choose at least one participating artist.';
  end if;
  if exists (
    select 1
    from unnest(p_member_ids) assigned(artist_id)
    where assigned.artist_id is null
  ) then
    raise exception 'Invalid artist assignment.';
  end if;
  if (
    select count(distinct assigned.artist_id)
    from unnest(p_member_ids) assigned(artist_id)
  ) <> cardinality(p_member_ids) then
    raise exception 'Duplicate artist assignments are not allowed.';
  end if;

  update public.projects
  set song_name = trim(p_song_name),
      start_date = p_start_date,
      deadline = p_deadline
  where id = p_project_id;

  delete from public.project_members
  where project_id = p_project_id
    and not (artist_id = any(p_member_ids));

  insert into public.project_members (project_id, artist_id)
  select p_project_id, assigned.artist_id
  from unnest(p_member_ids) assigned(artist_id)
  where not exists (
    select 1
    from public.project_members pm
    where pm.project_id = p_project_id
      and pm.artist_id = assigned.artist_id
  )
  on conflict (project_id, artist_id) do nothing;

  perform public.recalculate_project_recording_progress(p_project_id);
  perform public.sync_recording_from_project(p_project_id);
  return public.get_project(p_project_id);
end;
$$;

revoke all on function public.update_project(uuid, text, date, date, integer, boolean, uuid[]) from public, anon;
grant execute on function public.update_project(uuid, text, date, date, integer, boolean, uuid[]) to authenticated;

create or replace function public.create_project(
  p_song_name text,
  p_start_date date,
  p_deadline date,
  p_progress integer,
  p_completed boolean,
  p_member_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  if not public.has_house_permission('projects', 'create') then
    raise exception 'You are not authorized to create projects.';
  end if;
  if nullif(trim(p_song_name), '') is null then
    raise exception 'Song name is required.';
  end if;
  if p_start_date is null or p_deadline is null then
    raise exception 'Start date and deadline are required.';
  end if;
  if p_deadline < p_start_date then
    raise exception 'Deadline cannot be earlier than the start date.';
  end if;
  if p_member_ids is null or cardinality(p_member_ids) = 0 then
    raise exception 'Choose at least one participating artist.';
  end if;
  if exists (
    select 1
    from unnest(p_member_ids) assigned(artist_id)
    where assigned.artist_id is null
  ) then
    raise exception 'Invalid artist assignment.';
  end if;
  if (
    select count(distinct assigned.artist_id)
    from unnest(p_member_ids) assigned(artist_id)
  ) <> cardinality(p_member_ids) then
    raise exception 'Duplicate artist assignments are not allowed.';
  end if;
  if exists (
    select 1
    from unnest(p_member_ids) assigned(artist_id)
    where not exists (
      select 1
      from public.artists a
      where a.id = assigned.artist_id
        and a.status = 'active'
    )
  ) then
    raise exception 'Only active artists can be newly assigned to a project.';
  end if;

  insert into public.projects (
    song_name, start_date, deadline, progress, completed, created_by
  ) values (
    trim(p_song_name),
    p_start_date,
    p_deadline,
    0,
    false,
    (select auth.uid())
  ) returning * into v_project;

  insert into public.project_members (project_id, artist_id)
  select v_project.id, assigned.artist_id
  from unnest(p_member_ids) assigned(artist_id)
  on conflict (project_id, artist_id) do nothing;

  perform public.recalculate_project_recording_progress(v_project.id);
  perform public.sync_recording_from_project(v_project.id);
  return public.get_project(v_project.id);
end;
$$;

revoke all on function public.create_project(text, date, date, integer, boolean, uuid[]) from public, anon;
grant execute on function public.create_project(text, date, date, integer, boolean, uuid[]) to authenticated;

do $$
declare
  v_project public.projects%rowtype;
begin
  for v_project in select * from public.projects
  loop
    perform public.recalculate_project_recording_progress(v_project.id);
  end loop;
end;
$$;

drop trigger if exists sync_recording_on_project_update on public.projects;
create trigger sync_recording_on_project_update
  after update of song_name, deadline on public.projects
  for each row execute function public.sync_recording_after_project_update();
