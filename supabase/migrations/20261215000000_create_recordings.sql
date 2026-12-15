insert into public.roles (id, name, is_system_admin)
values ('qtv', 'QTV', false)
on conflict (id) do update set name = excluded.name, is_system_admin = false;

alter table public.role_permissions
  drop constraint if exists role_permissions_page_action_check;
alter table public.role_permissions
  add constraint role_permissions_page_action_check check (
    (page_key = 'dashboard' and action_key = 'view')
    or (page_key in ('projects', 'votes') and action_key in ('view', 'create', 'edit', 'delete'))
    or (page_key = 'members' and action_key in ('view', 'edit', 'deactivate', 'assign_role'))
    or (page_key = 'settings' and action_key in ('view', 'edit'))
    or (page_key in ('vote_statistics', 'tiktok_releases', 'recordings', 'voice_review', 'recording_management')
      and action_key in ('view', 'create', 'edit', 'delete'))
  );

insert into public.role_permissions (role_id, page_key, action_key)
values
  ('member', 'recordings', 'view'),
  ('member', 'recordings', 'edit'),
  ('qtv', 'recordings', 'view'),
  ('qtv', 'recordings', 'create'),
  ('qtv', 'recordings', 'edit'),
  ('qtv', 'recordings', 'delete'),
  ('qtv', 'voice_review', 'view'),
  ('qtv', 'recording_management', 'view'),
  ('qtv', 'recording_management', 'create'),
  ('qtv', 'recording_management', 'edit'),
  ('qtv', 'recording_management', 'delete'),
  ('admin', 'recordings', 'view'),
  ('admin', 'recordings', 'create'),
  ('admin', 'recordings', 'edit'),
  ('admin', 'recordings', 'delete'),
  ('admin', 'voice_review', 'view'),
  ('admin', 'recording_management', 'view'),
  ('admin', 'recording_management', 'create'),
  ('admin', 'recording_management', 'edit'),
  ('admin', 'recording_management', 'delete')
on conflict do nothing;

create table if not exists public.recording_tasks (
  id uuid primary key default gen_random_uuid(),
  pj_id uuid references public.projects(id) on delete set null,
  song_name text not null,
  cover_url text,
  description text,
  reference_link text,
  beat_link text,
  deadline timestamptz,
  created_by uuid not null references public.profiles(id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recording_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.recording_tasks(id) on delete cascade,
  artist_id uuid not null references public.profiles(id) on delete restrict,
  role_in_song text not null,
  recording_section text,
  instruction text,
  status text not null default 'assigned'
    check (status in ('assigned', 'recording', 'pending_review', 'rejected', 'approved')),
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(task_id, artist_id)
);

create table if not exists public.voice_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.recording_assignments(id) on delete cascade,
  version integer not null check (version > 0),
  audio_url text not null,
  note text,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  unique(assignment_id, version)
);

create table if not exists public.voice_reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.voice_submissions(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  decision text not null check (decision in ('approved', 'rejected')),
  rejection_reason text,
  created_at timestamptz not null default now(),
  constraint voice_reviews_rejection_reason_check
    check (
      (decision = 'approved' and rejection_reason is null)
      or (decision = 'rejected' and length(trim(rejection_reason)) between 1 and 1000)
    )
);

create index if not exists recording_assignments_artist_status_idx
  on public.recording_assignments (artist_id, status, updated_at desc);
create index if not exists recording_assignments_task_idx
  on public.recording_assignments (task_id);
create index if not exists voice_submissions_assignment_idx
  on public.voice_submissions (assignment_id, submitted_at desc);
create index if not exists voice_submissions_status_idx
  on public.voice_submissions (status, submitted_at desc);

create or replace function public.is_recording_reviewer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_access_is_enabled((select auth.uid()))
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role in ('admin', 'qtv')
    );
$$;

create or replace function public.is_recording_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_recording_reviewer();
$$;

revoke all on function public.is_recording_reviewer() from public, anon;
revoke all on function public.is_recording_manager() from public, anon;
grant execute on function public.is_recording_reviewer() to authenticated;
grant execute on function public.is_recording_manager() to authenticated;

create or replace function public.set_recordings_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_recording_tasks_updated_at on public.recording_tasks;
create trigger set_recording_tasks_updated_at
  before update on public.recording_tasks
  for each row execute function public.set_recordings_updated_at();

drop trigger if exists set_recording_assignments_updated_at on public.recording_assignments;
create trigger set_recording_assignments_updated_at
  before update on public.recording_assignments
  for each row execute function public.set_recordings_updated_at();

alter table public.recording_tasks enable row level security;
alter table public.recording_assignments enable row level security;
alter table public.voice_submissions enable row level security;
alter table public.voice_reviews enable row level security;

drop policy if exists "Recording viewers can read tasks" on public.recording_tasks;
create policy "Recording viewers can read tasks"
  on public.recording_tasks for select to authenticated
  using (
    public.is_recording_manager()
    or exists (
      select 1 from public.recording_assignments a
      where a.task_id = recording_tasks.id and a.artist_id = (select auth.uid())
    )
  );

drop policy if exists "Recording managers can create tasks" on public.recording_tasks;
create policy "Recording managers can create tasks"
  on public.recording_tasks for insert to authenticated
  with check (public.is_recording_manager() and created_by = (select auth.uid()));

drop policy if exists "Recording managers can update tasks" on public.recording_tasks;
create policy "Recording managers can update tasks"
  on public.recording_tasks for update to authenticated
  using (public.is_recording_manager())
  with check (public.is_recording_manager());

drop policy if exists "Artists and reviewers can read assignments" on public.recording_assignments;
create policy "Artists and reviewers can read assignments"
  on public.recording_assignments for select to authenticated
  using (
    artist_id = (select auth.uid())
    or public.is_recording_reviewer()
  );

drop policy if exists "Recording managers can manage assignments" on public.recording_assignments;
create policy "Recording managers can manage assignments"
  on public.recording_assignments for all to authenticated
  using (public.is_recording_manager())
  with check (public.is_recording_manager());

drop policy if exists "Artists and reviewers can read submissions" on public.voice_submissions;
create policy "Artists and reviewers can read submissions"
  on public.voice_submissions for select to authenticated
  using (
    public.is_recording_reviewer()
    or exists (
      select 1 from public.recording_assignments a
      where a.id = voice_submissions.assignment_id
        and a.artist_id = (select auth.uid())
    )
  );

drop policy if exists "Artists can insert their own submissions" on public.voice_submissions;
create policy "Artists can insert their own submissions"
  on public.voice_submissions for insert to authenticated
  with check (
    exists (
      select 1 from public.recording_assignments a
      where a.id = assignment_id
        and a.artist_id = (select auth.uid())
    )
  );

drop policy if exists "No direct submission updates" on public.voice_submissions;
create policy "No direct submission updates"
  on public.voice_submissions for update to authenticated
  using (false)
  with check (false);

drop policy if exists "No direct submission deletes" on public.voice_submissions;
create policy "No direct submission deletes"
  on public.voice_submissions for delete to authenticated
  using (false);

drop policy if exists "Artists and reviewers can read reviews" on public.voice_reviews;
create policy "Artists and reviewers can read reviews"
  on public.voice_reviews for select to authenticated
  using (
    public.is_recording_reviewer()
    or exists (
      select 1
      from public.voice_submissions s
      join public.recording_assignments a on a.id = s.assignment_id
      where s.id = voice_reviews.submission_id
        and a.artist_id = (select auth.uid())
    )
  );

drop policy if exists "No direct review writes" on public.voice_reviews;
create policy "No direct review writes"
  on public.voice_reviews for all to authenticated
  using (false)
  with check (false);

grant select, insert, update on public.recording_tasks to authenticated;
grant select, insert, update, delete on public.recording_assignments to authenticated;
grant select, insert on public.voice_submissions to authenticated;
grant select on public.voice_reviews to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'recording-files',
  'recording-files',
  false,
  104857600,
  array['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/flac', 'audio/webm', 'application/octet-stream']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Recording artists can upload recordings" on storage.objects;
create policy "Recording artists can upload recordings"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recording-files'
    and (name like (select auth.uid())::text || '/%' or public.is_recording_reviewer())
  );

drop policy if exists "Recording artists and reviewers can download recordings" on storage.objects;
create policy "Recording artists and reviewers can download recordings"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'recording-files'
    and (
      name like (select auth.uid())::text || '/%'
      or public.is_recording_reviewer()
    )
  );

create or replace function public.create_recording_task(
  p_project_id uuid,
  p_song_name text,
  p_cover_url text,
  p_description text,
  p_reference_link text,
  p_beat_link text,
  p_deadline timestamptz,
  p_assignments jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_id uuid;
  v_assignment jsonb;
begin
  if not public.is_recording_manager() then
    raise exception 'Only an active Admin or QTV can create recording tasks.';
  end if;
  if nullif(trim(p_song_name), '') is null then
    raise exception 'Song name is required.';
  end if;
  if p_assignments is null or jsonb_typeof(p_assignments) <> 'array' or jsonb_array_length(p_assignments) = 0 then
    raise exception 'Choose at least one artist assignment.';
  end if;
  if p_project_id is not null and not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'The related PJ no longer exists.';
  end if;

  insert into public.recording_tasks (
    pj_id, song_name, cover_url, description, reference_link, beat_link, deadline, created_by
  ) values (
    p_project_id, trim(p_song_name), nullif(trim(p_cover_url), ''),
    nullif(trim(p_description), ''), nullif(trim(p_reference_link), ''),
    nullif(trim(p_beat_link), ''), p_deadline, (select auth.uid())
  ) returning id into v_task_id;

  for v_assignment in select * from jsonb_array_elements(p_assignments)
  loop
    if nullif(trim(coalesce(v_assignment ->> 'artist_id', '')), '') is null
      or nullif(trim(coalesce(v_assignment ->> 'role_in_song', '')), '') is null then
      raise exception 'Each assignment requires an artist and vocal role.';
    end if;
    if not exists (
      select 1 from public.profiles p
      where p.id = (v_assignment ->> 'artist_id')::uuid
        and p.status = 'active'
        and p.approval_status = 'approved'
    ) then
      raise exception 'Only active, approved members can receive recording assignments.';
    end if;

    insert into public.recording_assignments (
      task_id, artist_id, role_in_song, recording_section, instruction, status, assigned_by
    ) values (
      v_task_id,
      (v_assignment ->> 'artist_id')::uuid,
      trim(v_assignment ->> 'role_in_song'),
      nullif(trim(coalesce(v_assignment ->> 'recording_section', '')), ''),
      nullif(trim(coalesce(v_assignment ->> 'instruction', '')), ''),
      'assigned',
      (select auth.uid())
    );
  end loop;

  return v_task_id;
end;
$$;

create or replace function public.start_recording(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment public.recording_assignments%rowtype;
begin
  select * into v_assignment
  from public.recording_assignments
  where id = p_assignment_id
  for update;
  if not found then raise exception 'Recording assignment not found.'; end if;
  if v_assignment.artist_id <> (select auth.uid()) then
    raise exception 'You can only update your own recording assignment.';
  end if;
  if v_assignment.status not in ('assigned', 'rejected') then
    raise exception 'This recording cannot be started from its current status.';
  end if;
  update public.recording_assignments
  set status = 'recording'
  where id = p_assignment_id;
end;
$$;

create or replace function public.submit_recording(
  p_assignment_id uuid,
  p_audio_url text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment public.recording_assignments%rowtype;
  v_submission_id uuid;
  v_version integer;
begin
  select * into v_assignment
  from public.recording_assignments
  where id = p_assignment_id
  for update;
  if not found then raise exception 'Recording assignment not found.'; end if;
  if v_assignment.artist_id <> (select auth.uid()) then
    raise exception 'You can only submit your own recording.';
  end if;
  if nullif(trim(p_audio_url), '') is null then
    raise exception 'Audio URL or uploaded recording is required.';
  end if;
  if v_assignment.status not in ('assigned', 'recording', 'rejected') then
    raise exception 'This recording is not ready for submission.';
  end if;

  select coalesce(max(s.version), 0) + 1
  into v_version
  from public.voice_submissions s
  where s.assignment_id = p_assignment_id;

  insert into public.voice_submissions (
    assignment_id, version, audio_url, note, status, submitted_at
  ) values (
    p_assignment_id, v_version, trim(p_audio_url),
    nullif(trim(p_note), ''), 'pending_review', now()
  ) returning id into v_submission_id;

  update public.recording_assignments
  set status = 'pending_review'
  where id = p_assignment_id;

  return v_submission_id;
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
  set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now()
  where id = p_submission_id;

  insert into public.voice_reviews (submission_id, reviewer_id, decision)
  values (p_submission_id, (select auth.uid()), 'approved');

  update public.recording_assignments
  set status = 'approved'
  where id = v_submission.assignment_id;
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
  set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now()
  where id = p_submission_id;

  insert into public.voice_reviews (submission_id, reviewer_id, decision, rejection_reason)
  values (p_submission_id, (select auth.uid()), 'rejected', v_reason);

  update public.recording_assignments
  set status = 'rejected'
  where id = v_submission.assignment_id;
end;
$$;

create or replace function public.cancel_recording_task(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_recording_manager() then
    raise exception 'Only an active Admin or QTV can cancel recording tasks.';
  end if;
  if not exists (select 1 from public.recording_tasks where id = p_task_id) then
    raise exception 'Recording task not found.';
  end if;
  update public.recording_tasks set cancelled_at = now() where id = p_task_id;
end;
$$;

create or replace function public.update_recording_task(
  p_task_id uuid,
  p_project_id uuid,
  p_song_name text,
  p_cover_url text,
  p_description text,
  p_reference_link text,
  p_beat_link text,
  p_deadline timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_recording_manager() then
    raise exception 'Only an active Admin or QTV can edit recording tasks.';
  end if;
  if not exists (select 1 from public.recording_tasks where id = p_task_id) then
    raise exception 'Recording task not found.';
  end if;
  if nullif(trim(p_song_name), '') is null then
    raise exception 'Song name is required.';
  end if;
  if p_project_id is not null and not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'The related PJ no longer exists.';
  end if;

  update public.recording_tasks
  set pj_id = p_project_id,
      song_name = trim(p_song_name),
      cover_url = nullif(trim(p_cover_url), ''),
      description = nullif(trim(p_description), ''),
      reference_link = nullif(trim(p_reference_link), ''),
      beat_link = nullif(trim(p_beat_link), ''),
      deadline = p_deadline
  where id = p_task_id;
end;
$$;

create or replace function public.update_recording_assignment(
  p_assignment_id uuid,
  p_role_in_song text,
  p_recording_section text,
  p_instruction text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_recording_manager() then
    raise exception 'Only an active Admin or QTV can edit recording assignments.';
  end if;
  if nullif(trim(p_role_in_song), '') is null then
    raise exception 'Vocal role is required.';
  end if;
  if not exists (select 1 from public.recording_assignments where id = p_assignment_id) then
    raise exception 'Recording assignment not found.';
  end if;

  update public.recording_assignments
  set role_in_song = trim(p_role_in_song),
      recording_section = nullif(trim(p_recording_section), ''),
      instruction = nullif(trim(p_instruction), '')
  where id = p_assignment_id;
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
    and t.cancelled_at is null;
$$;

create or replace function public.list_voice_submissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'assignment_id', a.id,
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
    ) order by s.submitted_at desc
  ), '[]'::jsonb)
  from public.voice_submissions s
  join public.recording_assignments a on a.id = s.assignment_id
  join public.recording_tasks t on t.id = a.task_id
  join public.profiles p on p.id = a.artist_id
  where public.is_recording_reviewer();
$$;

create or replace function public.list_recording_tasks()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'pj_id', t.pj_id,
      'song_name', t.song_name,
      'cover_url', t.cover_url,
      'description', t.description,
      'reference_link', t.reference_link,
      'beat_link', t.beat_link,
      'deadline', t.deadline,
      'cancelled_at', t.cancelled_at,
      'created_at', t.created_at,
      'updated_at', t.updated_at,
      'assignments', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'artist_id', a.artist_id,
            'artist_name', p.stage_name,
            'role_in_song', a.role_in_song,
            'recording_section', a.recording_section,
            'instruction', a.instruction,
            'status', a.status
          ) order by p.stage_name
        )
        from public.recording_assignments a
        join public.profiles p on p.id = a.artist_id
        where a.task_id = t.id
      ), '[]'::jsonb)
    ) order by t.created_at desc
  ), '[]'::jsonb)
  from public.recording_tasks t
  where public.is_recording_manager();
$$;

create or replace function public.recording_statistics()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_recording_reviewer() then jsonb_build_object(
      'total_assignments', (select count(*) from public.recording_assignments),
      'pending_review', (select count(*) from public.recording_assignments where status = 'pending_review'),
      'approved', (select count(*) from public.recording_assignments where status = 'approved'),
      'rejected', (select count(*) from public.recording_assignments where status = 'rejected'),
      'overdue', (
        select count(*) from public.recording_assignments a
        join public.recording_tasks t on t.id = a.task_id
        where t.cancelled_at is null
          and t.deadline is not null
          and t.deadline < now()
          and a.status <> 'approved'
      )
    )
    else jsonb_build_object(
      'total_assignments', (select count(*) from public.recording_assignments where artist_id = (select auth.uid())),
      'assigned', (select count(*) from public.recording_assignments where artist_id = (select auth.uid()) and status = 'assigned'),
      'recording', (select count(*) from public.recording_assignments where artist_id = (select auth.uid()) and status = 'recording'),
      'pending_review', (select count(*) from public.recording_assignments where artist_id = (select auth.uid()) and status = 'pending_review'),
      'rejected', (select count(*) from public.recording_assignments where artist_id = (select auth.uid()) and status = 'rejected'),
      'approved', (select count(*) from public.recording_assignments where artist_id = (select auth.uid()) and status = 'approved')
    )
  end;
$$;

revoke all on function public.create_recording_task(uuid, text, text, text, text, text, timestamptz, jsonb) from public, anon;
revoke all on function public.start_recording(uuid) from public, anon;
revoke all on function public.submit_recording(uuid, text, text) from public, anon;
revoke all on function public.approve_recording(uuid) from public, anon;
revoke all on function public.reject_recording(uuid, text) from public, anon;
revoke all on function public.cancel_recording_task(uuid) from public, anon;
revoke all on function public.update_recording_task(uuid, uuid, text, text, text, text, text, timestamptz) from public, anon;
revoke all on function public.update_recording_assignment(uuid, text, text, text) from public, anon;
revoke all on function public.list_my_recordings() from public, anon;
revoke all on function public.list_voice_submissions() from public, anon;
revoke all on function public.list_recording_tasks() from public, anon;
revoke all on function public.recording_statistics() from public, anon;

grant execute on function public.create_recording_task(uuid, text, text, text, text, text, timestamptz, jsonb) to authenticated;
grant execute on function public.start_recording(uuid) to authenticated;
grant execute on function public.submit_recording(uuid, text, text) to authenticated;
grant execute on function public.approve_recording(uuid) to authenticated;
grant execute on function public.reject_recording(uuid, text) to authenticated;
grant execute on function public.cancel_recording_task(uuid) to authenticated;
grant execute on function public.update_recording_task(uuid, uuid, text, text, text, text, text, timestamptz) to authenticated;
grant execute on function public.update_recording_assignment(uuid, text, text, text) to authenticated;
grant execute on function public.list_my_recordings() to authenticated;
grant execute on function public.list_voice_submissions() to authenticated;
grant execute on function public.list_recording_tasks() to authenticated;
grant execute on function public.recording_statistics() to authenticated;

-- Keep recording tasks synchronized with existing PJ data.
-- One PJ becomes one recording task. Active, approved account mappings
-- from project_members become independent recording assignments.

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
      pj_id,
      song_name,
      description,
      deadline,
      created_by
    ) values (
      p_project_id,
      v_project.song_name,
      'Được đồng bộ từ Quản lý PJ',
      v_project.deadline::timestamptz,
      v_creator
    )
    returning id into v_task_id;
  else
    update public.recording_tasks
    set song_name = v_project.song_name,
        deadline = v_project.deadline::timestamptz,
        cancelled_at = null
    where id = v_task_id;
  end if;

  insert into public.recording_assignments (
    task_id,
    artist_id,
    role_in_song,
    status,
    assigned_by
  )
  select
    v_task_id,
    p.id,
    'Thành viên tham gia PJ',
    'assigned',
    v_creator
  from public.project_members pm
  join public.profiles p
    on p.artist_id = pm.artist_id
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
end;
$$;

create or replace function public.sync_recording_after_project_insert()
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

create or replace function public.cancel_recording_from_project_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.recording_tasks
  set cancelled_at = coalesce(cancelled_at, now())
  where pj_id = old.id;
  return old;
end;
$$;

create or replace function public.sync_recording_after_project_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.sync_recording_from_project(old.project_id);
    return old;
  end if;
  perform public.sync_recording_from_project(new.project_id);
  return new;
end;
$$;

drop trigger if exists sync_recording_on_project_insert on public.projects;
create trigger sync_recording_on_project_insert
  after insert on public.projects
  for each row execute function public.sync_recording_after_project_insert();

drop trigger if exists sync_recording_on_project_update on public.projects;
create trigger sync_recording_on_project_update
  after update of song_name, deadline, completed, progress on public.projects
  for each row execute function public.sync_recording_after_project_update();

drop trigger if exists cancel_recording_on_project_delete on public.projects;
create trigger cancel_recording_on_project_delete
  before delete on public.projects
  for each row execute function public.cancel_recording_from_project_delete();

drop trigger if exists sync_recording_on_project_member_insert on public.project_members;
create trigger sync_recording_on_project_member_insert
  after insert or delete on public.project_members
  for each row execute function public.sync_recording_after_project_member_change();

-- Backfill all existing PJ rows and their current artist mappings.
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

revoke all on function public.sync_recording_from_project(uuid) from public, anon;
revoke all on function public.sync_recording_after_project_insert() from public, anon;
revoke all on function public.sync_recording_after_project_update() from public, anon;
revoke all on function public.cancel_recording_from_project_delete() from public, anon;
revoke all on function public.sync_recording_after_project_member_change() from public, anon;
