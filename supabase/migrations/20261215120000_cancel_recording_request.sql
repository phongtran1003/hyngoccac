alter table public.voice_submissions
  add column if not exists previous_assignment_status text;

update public.voice_submissions current_submission
set previous_assignment_status = case
  when exists (
    select 1
    from public.voice_submissions previous_submission
    where previous_submission.assignment_id = current_submission.assignment_id
      and previous_submission.version < current_submission.version
      and previous_submission.status = 'rejected'
  ) then 'rejected'
  else 'assigned'
end
where previous_assignment_status is null;

alter table public.voice_submissions
  alter column previous_assignment_status set default 'assigned',
  alter column previous_assignment_status set not null,
  drop constraint if exists voice_submissions_previous_assignment_status_check,
  add constraint voice_submissions_previous_assignment_status_check
    check (previous_assignment_status in ('assigned', 'recording', 'rejected')),
  drop constraint if exists voice_submissions_status_check,
  add constraint voice_submissions_status_check
    check (status in ('pending_review', 'approved', 'rejected', 'cancelled'));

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

  if not found then
    raise exception 'Recording assignment not found.';
  end if;
  if v_assignment.artist_id <> (select auth.uid()) then
    raise exception 'You can only submit a request for your own recording assignment.';
  end if;
  if v_assignment.status not in ('assigned', 'recording', 'rejected') then
    raise exception 'This recording request is not ready for submission.';
  end if;

  select coalesce(max(s.version), 0) + 1
  into v_version
  from public.voice_submissions s
  where s.assignment_id = p_assignment_id;

  insert into public.voice_submissions (
    assignment_id,
    version,
    audio_url,
    note,
    status,
    submitted_at,
    previous_assignment_status
  ) values (
    p_assignment_id,
    v_version,
    nullif(trim(p_audio_url), ''),
    nullif(trim(p_note), ''),
    'pending_review',
    now(),
    v_assignment.status
  ) returning id into v_submission_id;

  update public.recording_assignments
  set status = 'pending_review'
  where id = p_assignment_id;

  return v_submission_id;
end;
$$;

create or replace function public.cancel_recording_request(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_submission public.voice_submissions%rowtype;
  v_assignment public.recording_assignments%rowtype;
  v_project_id uuid;
begin
  if v_user_id is null or not public.account_access_is_enabled(v_user_id) then
    raise exception 'An active, verified account is required to cancel a recording request.';
  end if;

  select s.*
  into v_submission
  from public.voice_submissions s
  join public.recording_assignments a on a.id = s.assignment_id
  where s.assignment_id = p_assignment_id
    and s.status = 'pending_review'
    and a.artist_id = v_user_id
  order by s.version desc
  limit 1
  for update of s;

  if not found then
    raise exception 'There is no pending recording request to cancel.';
  end if;

  select a.*
  into v_assignment
  from public.recording_assignments a
  where a.id = p_assignment_id
    and a.artist_id = v_user_id
  for update;

  if not found or v_assignment.status <> 'pending_review' then
    raise exception 'This recording request is no longer waiting for review.';
  end if;

  update public.voice_submissions
  set status = 'cancelled'
  where id = v_submission.id
    and status = 'pending_review';

  if not found then
    raise exception 'This recording request is no longer waiting for review.';
  end if;

  update public.recording_assignments
  set status = v_submission.previous_assignment_status
  where id = p_assignment_id
    and status = 'pending_review';

  if not found then
    raise exception 'This recording request is no longer waiting for review.';
  end if;

  select t.pj_id
  into v_project_id
  from public.recording_tasks t
  where t.id = v_assignment.task_id;

  if v_project_id is not null then
    perform public.recalculate_project_recording_progress(v_project_id);
  end if;
end;
$$;

revoke all on function public.submit_recording(uuid, text, text) from public, anon;
revoke all on function public.cancel_recording_request(uuid) from public, anon;
grant execute on function public.submit_recording(uuid, text, text) to authenticated;
grant execute on function public.cancel_recording_request(uuid) to authenticated;
