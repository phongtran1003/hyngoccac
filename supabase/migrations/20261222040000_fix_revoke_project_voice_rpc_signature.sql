drop function if exists public.revoke_project_voice_approval(uuid, uuid);

create function public.revoke_project_voice_approval(
  p_artist_id uuid,
  p_project_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment public.recording_assignments%rowtype;
  v_submission public.voice_submissions%rowtype;
  v_changed boolean := false;
  v_submission_revoked boolean;
  v_next_status text;
begin
  if (select auth.uid()) is null or not public.is_recording_reviewer() then
    raise exception 'Only an active Admin or QTV can revoke project voice approval.';
  end if;

  perform 1
  from public.project_members pm
  where pm.project_id = p_project_id
    and pm.artist_id = p_artist_id
  for update;
  if not found then
    raise exception 'This artist is not assigned to the project.';
  end if;

  update public.project_members
  set manual_voice_approved_at = null,
      manual_voice_approved_by = null
  where project_id = p_project_id
    and artist_id = p_artist_id
    and manual_voice_approved_at is not null;
  v_changed := found;

  for v_assignment in
    select a.*
    from public.recording_assignments a
    join public.recording_tasks t on t.id = a.task_id
    join public.profiles p on p.id = a.artist_id
    where t.pj_id = p_project_id
      and t.cancelled_at is null
      and p.artist_id = p_artist_id
    for update of a
  loop
    v_submission_revoked := false;
    select s.*
    into v_submission
    from public.voice_submissions s
    where s.assignment_id = v_assignment.id
    order by s.version desc
    limit 1
    for update;

    if found and v_submission.status = 'approved' then
      update public.voice_submissions
      set status = 'rejected',
          reviewed_by = (select auth.uid()),
          reviewed_at = now()
      where id = v_submission.id;

      insert into public.voice_reviews (
        submission_id, reviewer_id, decision, rejection_reason
      ) values (
        v_submission.id,
        (select auth.uid()),
        'rejected',
        'Đã gỡ duyệt trong Quản lý PJ; vui lòng thu và gửi lại voice.'
      );
      v_submission.status := 'rejected';
      v_submission_revoked := true;
      v_changed := true;
    end if;

    if v_assignment.project_manual_approved
      or v_assignment.status = 'approved'
      or v_submission_revoked then
      v_next_status := case
        when v_submission_revoked then 'rejected'
        when not found then coalesce(v_assignment.status_before_project_approval, 'assigned')
        when v_submission.status = 'pending_review' then 'pending_review'
        when v_submission.status = 'rejected' then 'rejected'
        when v_submission.status = 'cancelled' then coalesce(v_submission.previous_assignment_status, 'assigned')
        else coalesce(v_assignment.status_before_project_approval, 'assigned')
      end;

      update public.recording_assignments
      set status = v_next_status,
          project_manual_approved = false,
          status_before_project_approval = null
      where id = v_assignment.id;
      v_changed := true;
    end if;
  end loop;

  if not v_changed then
    raise exception 'No approved voice was found for this artist in the project.';
  end if;

  perform public.recalculate_project_recording_progress(p_project_id);
end;
$$;

revoke all on function public.revoke_project_voice_approval(uuid, uuid) from public, anon;
grant execute on function public.revoke_project_voice_approval(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
