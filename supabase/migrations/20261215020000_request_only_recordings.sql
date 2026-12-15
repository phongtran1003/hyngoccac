alter table public.voice_submissions
  alter column audio_url drop not null;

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
  if v_assignment.status not in ('assigned', 'rejected') then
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
    submitted_at
  ) values (
    p_assignment_id,
    v_version,
    nullif(trim(p_audio_url), ''),
    nullif(trim(p_note), ''),
    'pending_review',
    now()
  ) returning id into v_submission_id;

  update public.recording_assignments
  set status = 'pending_review'
  where id = p_assignment_id;

  return v_submission_id;
end;
$$;

revoke all on function public.submit_recording(uuid, text, text) from public, anon;
grant execute on function public.submit_recording(uuid, text, text) to authenticated;
