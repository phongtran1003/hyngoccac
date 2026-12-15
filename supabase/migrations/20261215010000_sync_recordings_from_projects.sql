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
