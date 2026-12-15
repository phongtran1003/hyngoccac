create or replace function public.recording_statistics()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'total_assignments', (
      select count(*)
      from public.recording_assignments a
      where a.artist_id = (select auth.uid())
    ),
    'recording', (
      select count(*)
      from public.recording_assignments a
      join public.recording_tasks t on t.id = a.task_id
      where a.artist_id = (select auth.uid())
        and a.removed_from_project_at is null
        and t.cancelled_at is null
        and a.status in ('assigned', 'recording', 'rejected')
    ),
    'pending_review', (
      select count(*)
      from public.recording_assignments a
      join public.recording_tasks t on t.id = a.task_id
      where a.artist_id = (select auth.uid())
        and a.removed_from_project_at is null
        and t.cancelled_at is null
        and a.status = 'pending_review'
    ),
    'rejected', (
      select count(*)
      from public.recording_assignments a
      join public.recording_tasks t on t.id = a.task_id
      where a.artist_id = (select auth.uid())
        and a.removed_from_project_at is null
        and t.cancelled_at is null
        and a.status = 'rejected'
    ),
    'approved', (
      select count(*)
      from public.recording_assignments a
      join public.recording_tasks t on t.id = a.task_id
      where a.artist_id = (select auth.uid())
        and a.removed_from_project_at is null
        and t.cancelled_at is null
        and a.status = 'approved'
    )
  );
$$;

revoke all on function public.recording_statistics() from public, anon;
grant execute on function public.recording_statistics() to authenticated;
