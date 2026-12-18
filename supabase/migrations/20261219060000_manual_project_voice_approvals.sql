alter table public.project_members
  add column if not exists manual_voice_approved_at timestamptz,
  add column if not exists manual_voice_approved_by uuid references public.profiles(id) on delete set null;

alter table public.recording_assignments
  add column if not exists project_manual_approved boolean not null default false,
  add column if not exists status_before_project_approval text;

create index if not exists recording_assignments_project_manual_approved_idx
  on public.recording_assignments (task_id, artist_id)
  where project_manual_approved;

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
  from public.project_members pm
  where pm.project_id = p_project_id
    and (
      pm.manual_voice_approved_at is not null
      or exists (
        select 1
        from public.recording_assignments a
        join public.recording_tasks t on t.id = a.task_id
        join public.profiles p on p.id = a.artist_id
        where t.pj_id = p_project_id
          and t.cancelled_at is null
          and p.artist_id = pm.artist_id
          and a.status = 'approved'
          and not a.project_manual_approved
      )
    );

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

  insert into public.recording_assignments as existing (
    task_id, artist_id, role_in_song, status, assigned_by,
    project_manual_approved, status_before_project_approval
  )
  select
    v_task_id,
    p.id,
    'Thành viên tham gia PJ',
    case when pm.manual_voice_approved_at is null then 'assigned' else 'approved' end,
    v_creator,
    pm.manual_voice_approved_at is not null,
    case when pm.manual_voice_approved_at is null then null else 'assigned' end
  from public.project_members pm
  join public.profiles p on p.artist_id = pm.artist_id
  where pm.project_id = p_project_id
    and p.status = 'active'
    and p.approval_status = 'approved'
  on conflict (task_id, artist_id) do update
  set status = case
        when excluded.project_manual_approved then 'approved'
        when existing.project_manual_approved then coalesce(
          (
            select case s.status
              when 'pending_review' then 'pending_review'
              when 'approved' then 'approved'
              when 'rejected' then 'rejected'
              else null
            end
            from public.voice_submissions s
            where s.assignment_id = existing.id
            order by s.version desc
            limit 1
          ),
          existing.status_before_project_approval,
          'assigned'
        )
        else existing.status
      end,
      status_before_project_approval = case
        when excluded.project_manual_approved
          and not existing.project_manual_approved
          then existing.status
        when not excluded.project_manual_approved then null
        else existing.status_before_project_approval
      end,
      project_manual_approved = excluded.project_manual_approved;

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

create or replace function public.list_projects()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'song_name', p.song_name,
      'start_date', p.start_date,
      'deadline', p.deadline,
      'progress', p.progress,
      'completed', p.completed,
      'updated_at', p.updated_at,
      'member_ids', coalesce((
        select jsonb_agg(pm.artist_id order by pm.artist_id)
        from public.project_members pm
        where pm.project_id = p.id
      ), '[]'::jsonb),
      'manual_voice_approved_member_ids', coalesce((
        select jsonb_agg(pm.artist_id order by pm.artist_id)
        from public.project_members pm
        where pm.project_id = p.id
          and pm.manual_voice_approved_at is not null
      ), '[]'::jsonb),
      'recording_approved_member_ids', coalesce((
        select jsonb_agg(pm.artist_id order by pm.artist_id)
        from public.project_members pm
        where pm.project_id = p.id
          and exists (
            select 1
            from public.recording_assignments a
            join public.recording_tasks t on t.id = a.task_id
            join public.profiles profile on profile.id = a.artist_id
            where t.pj_id = p.id
              and t.cancelled_at is null
              and profile.artist_id = pm.artist_id
              and a.status = 'approved'
              and not a.project_manual_approved
          )
      ), '[]'::jsonb)
    )
    order by p.updated_at desc, p.id
  ), '[]'::jsonb)
  from public.projects p
  where (select auth.uid()) is not null
    and public.has_house_permission('projects', 'view');
$$;

create or replace function public.get_project(p_project_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'song_name', p.song_name,
    'start_date', p.start_date,
    'deadline', p.deadline,
    'progress', p.progress,
    'completed', p.completed,
    'updated_at', p.updated_at,
    'member_ids', coalesce((
      select jsonb_agg(pm.artist_id order by pm.artist_id)
      from public.project_members pm
      where pm.project_id = p.id
    ), '[]'::jsonb),
    'manual_voice_approved_member_ids', coalesce((
      select jsonb_agg(pm.artist_id order by pm.artist_id)
      from public.project_members pm
      where pm.project_id = p.id
        and pm.manual_voice_approved_at is not null
    ), '[]'::jsonb),
    'recording_approved_member_ids', coalesce((
      select jsonb_agg(pm.artist_id order by pm.artist_id)
      from public.project_members pm
      where pm.project_id = p.id
        and exists (
          select 1
          from public.recording_assignments a
          join public.recording_tasks t on t.id = a.task_id
          join public.profiles profile on profile.id = a.artist_id
          where t.pj_id = p.id
            and t.cancelled_at is null
            and profile.artist_id = pm.artist_id
            and a.status = 'approved'
            and not a.project_manual_approved
        )
    ), '[]'::jsonb)
  )
  from public.projects p
  where p.id = p_project_id
    and (select auth.uid()) is not null
    and (
      public.has_house_permission('projects', 'view')
      or public.has_house_permission('projects', 'create')
      or public.has_house_permission('projects', 'edit')
      or public.has_house_permission('projects', 'delete')
    );
$$;

create or replace function public.update_project_with_voice_approvals(
  p_project_id uuid,
  p_song_name text,
  p_start_date date,
  p_deadline date,
  p_progress integer,
  p_completed boolean,
  p_member_ids uuid[],
  p_manual_voice_approved_artist_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manual_ids uuid[] := coalesce(p_manual_voice_approved_artist_ids, '{}'::uuid[]);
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
  if p_progress is null or p_progress < 0 or p_progress > 100 then
    raise exception 'Progress must be between 0 and 100.';
  end if;
  if p_member_ids is null or cardinality(p_member_ids) = 0 then
    raise exception 'Choose at least one participating artist.';
  end if;
  if exists (
    select 1 from unnest(p_member_ids) assigned(artist_id)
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
    select 1 from unnest(v_manual_ids) assigned(artist_id)
    where assigned.artist_id is null
  ) then
    raise exception 'Invalid manual voice approval.';
  end if;
  if (
    select count(distinct assigned.artist_id)
    from unnest(v_manual_ids) assigned(artist_id)
  ) <> cardinality(v_manual_ids) then
    raise exception 'Duplicate manual voice approvals are not allowed.';
  end if;
  if exists (
    select 1
    from unnest(v_manual_ids) assigned(artist_id)
    where not (assigned.artist_id = any(p_member_ids))
  ) then
    raise exception 'Only participating artists can be manually approved.';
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

  update public.project_members pm
  set manual_voice_approved_at = case
        when pm.artist_id = any(v_manual_ids) then coalesce(pm.manual_voice_approved_at, now())
        else null
      end,
      manual_voice_approved_by = case
        when pm.artist_id = any(v_manual_ids) then coalesce(pm.manual_voice_approved_by, (select auth.uid()))
        else null
      end
  where pm.project_id = p_project_id;

  perform public.sync_recording_from_project(p_project_id);
  return public.get_project(p_project_id);
end;
$$;

create or replace function public.list_voice_submissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(items.payload order by items.submitted_at desc), '[]'::jsonb)
  from (
    select
      s.submitted_at,
      jsonb_build_object(
        'id', s.id,
        'assignment_id', a.id,
        'approval_source', 'submission',
        'version', s.version,
        'audio_url', s.audio_url,
        'note', s.note,
        'status', s.status,
        'submitted_at', s.submitted_at,
        'reviewed_by', s.reviewed_by,
        'reviewed_at', s.reviewed_at,
        'artist_id', a.artist_id,
        'artist_name', p.stage_name,
        'song_name', t.song_name,
        'cover_url', t.cover_url,
        'role_in_song', a.role_in_song,
        'recording_section', a.recording_section,
        'deadline', t.deadline,
        'rejection_reason', (
          select r.rejection_reason
          from public.voice_reviews r
          where r.submission_id = s.id
          order by r.created_at desc
          limit 1
        )
      ) as payload
    from public.voice_submissions s
    join public.recording_assignments a on a.id = s.assignment_id
    join public.recording_tasks t on t.id = a.task_id
    join public.profiles p on p.id = a.artist_id
    where not a.project_manual_approved
      or not exists (
        select 1
        from public.project_members pm
        where pm.project_id = t.pj_id
          and pm.artist_id = p.artist_id
          and pm.manual_voice_approved_at is not null
      )

    union all

    select manual_rows.submitted_at, manual_rows.payload
    from (
      select distinct on (pm.project_id, pm.artist_id)
        pm.manual_voice_approved_at as submitted_at,
        jsonb_build_object(
          'id', 'project-approval:' || a.id::text,
          'assignment_id', a.id,
          'approval_source', 'project',
          'version', 0,
          'audio_url', null,
          'note', null,
          'status', 'approved',
          'submitted_at', pm.manual_voice_approved_at,
          'reviewed_by', pm.manual_voice_approved_by,
          'reviewed_at', pm.manual_voice_approved_at,
          'artist_id', p.id,
          'artist_name', p.stage_name,
          'song_name', t.song_name,
          'cover_url', t.cover_url,
          'role_in_song', a.role_in_song,
          'recording_section', a.recording_section,
          'deadline', t.deadline,
          'rejection_reason', null
        ) as payload
      from public.project_members pm
      join public.profiles p on p.artist_id = pm.artist_id
      join public.recording_tasks t on t.pj_id = pm.project_id and t.cancelled_at is null
      join public.recording_assignments a
        on a.task_id = t.id
       and a.artist_id = p.id
       and a.project_manual_approved
      where pm.manual_voice_approved_at is not null
      order by pm.project_id, pm.artist_id, t.created_at
    ) manual_rows
  ) items
  where public.is_recording_reviewer();
$$;

revoke all on function public.update_project_with_voice_approvals(uuid, text, date, date, integer, boolean, uuid[], uuid[]) from public, anon;
grant execute on function public.update_project_with_voice_approvals(uuid, text, date, date, integer, boolean, uuid[], uuid[]) to authenticated;

revoke all on function public.recalculate_project_recording_progress(uuid) from public, anon;
grant execute on function public.recalculate_project_recording_progress(uuid) to authenticated;
