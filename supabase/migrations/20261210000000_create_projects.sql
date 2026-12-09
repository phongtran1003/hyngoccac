create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  song_name text not null,
  start_date date not null,
  deadline date not null,
  progress integer not null default 0,
  completed boolean not null default false,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_progress_check check (progress between 0 and 100),
  constraint projects_deadline_check check (deadline >= start_date),
  constraint projects_completed_progress_check check (not completed or progress = 100)
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (project_id, member_id)
);

create index if not exists projects_start_date_idx on public.projects(start_date);
create index if not exists projects_deadline_idx on public.projects(deadline);
create index if not exists projects_progress_idx on public.projects(progress);
create index if not exists projects_completed_idx on public.projects(completed);
create index if not exists projects_updated_at_idx on public.projects(updated_at desc);
create index if not exists project_members_member_id_idx on public.project_members(member_id);

create or replace function public.set_projects_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_projects_updated_at on public.projects;
create trigger set_projects_updated_at
  before update on public.projects
  for each row execute function public.set_projects_updated_at();

alter table public.projects enable row level security;
alter table public.project_members enable row level security;

drop policy if exists "Authenticated project viewers can read projects" on public.projects;
create policy "Authenticated project viewers can read projects"
  on public.projects for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('projects', 'view'));

drop policy if exists "Project creators can insert projects" on public.projects;
create policy "Project creators can insert projects"
  on public.projects for insert to authenticated
  with check ((select auth.uid()) is not null and public.has_house_permission('projects', 'create'));

drop policy if exists "Project editors can update projects" on public.projects;
create policy "Project editors can update projects"
  on public.projects for update to authenticated
  using (public.has_house_permission('projects', 'edit'))
  with check (public.has_house_permission('projects', 'edit'));

drop policy if exists "Project deleters can delete projects" on public.projects;
create policy "Project deleters can delete projects"
  on public.projects for delete to authenticated
  using (public.has_house_permission('projects', 'delete'));

drop policy if exists "Authenticated project viewers can read members" on public.project_members;
create policy "Authenticated project viewers can read members"
  on public.project_members for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('projects', 'view'));

drop policy if exists "Project creators can assign active members" on public.project_members;
create policy "Project creators can assign active members"
  on public.project_members for insert to authenticated
  with check (
    (
      public.has_house_permission('projects', 'create')
      or public.has_house_permission('projects', 'edit')
    )
    and exists (
      select 1 from public.profiles p
      where p.id = member_id and p.status = 'active'
    )
  );

drop policy if exists "Project editors can update assignments" on public.project_members;
create policy "Project editors can update assignments"
  on public.project_members for update to authenticated
  using (public.has_house_permission('projects', 'edit'))
  with check (
    public.has_house_permission('projects', 'edit')
    and exists (
      select 1 from public.profiles p
      where p.id = member_id and p.status = 'active'
    )
  );

drop policy if exists "Project editors can remove assignments" on public.project_members;
create policy "Project editors can remove assignments"
  on public.project_members for delete to authenticated
  using (public.has_house_permission('projects', 'edit'));

grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.project_members to authenticated;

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
        select jsonb_agg(pm.member_id order by pm.member_id)
        from public.project_members pm
        where pm.project_id = p.id
      ), '[]'::jsonb)
    )
    order by p.updated_at desc, p.id
  ), '[]'::jsonb)
  from public.projects p
  where (select auth.uid()) is not null
    and public.has_house_permission('projects', 'view');
$$;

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
  v_progress integer;
begin
  if not public.has_house_permission('projects', 'create') then
    raise exception 'You are not authorized to create projects.';
  end if;

  if nullif(trim(p_song_name), '') is null then raise exception 'Song name is required.'; end if;
  if p_start_date is null or p_deadline is null then raise exception 'Start date and deadline are required.'; end if;
  if p_deadline < p_start_date then raise exception 'Deadline cannot be earlier than the start date.'; end if;
  if p_progress is null or p_progress < 0 or p_progress > 100 then raise exception 'Progress must be between 0 and 100.'; end if;
  if p_member_ids is null or cardinality(p_member_ids) = 0 then raise exception 'Choose at least one participating member.'; end if;

  v_progress := case when p_completed or p_progress >= 100 then 100 else p_progress end;
  if exists (select 1 from unnest(p_member_ids) id where id is null) then raise exception 'Invalid member assignment.'; end if;
  if (select count(distinct id) from unnest(p_member_ids) id) <> cardinality(p_member_ids) then raise exception 'Duplicate member assignments are not allowed.'; end if;
  if exists (
    select 1
    from unnest(p_member_ids) id
    where not exists (
      select 1 from public.profiles p
      where p.id = id and p.status = 'active'
    )
  ) then raise exception 'Only active house members can be newly assigned to a project.'; end if;

  insert into public.projects (
    song_name, start_date, deadline, progress, completed, created_by
  ) values (
    trim(p_song_name), p_start_date, p_deadline, v_progress, p_completed or p_progress >= 100, (select auth.uid())
  ) returning * into v_project;

  insert into public.project_members (project_id, member_id)
  select v_project.id, distinct_id
  from (select distinct id as distinct_id from unnest(p_member_ids) id) assignments;

  return public.get_project(v_project.id);
end;
$$;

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
declare
  v_progress integer;
begin
  if not public.has_house_permission('projects', 'edit') then
    raise exception 'You are not authorized to edit projects.';
  end if;
  if not exists (select 1 from public.projects where id = p_project_id) then raise exception 'This project no longer exists.'; end if;
  if nullif(trim(p_song_name), '') is null then raise exception 'Song name is required.'; end if;
  if p_start_date is null or p_deadline is null then raise exception 'Start date and deadline are required.'; end if;
  if p_deadline < p_start_date then raise exception 'Deadline cannot be earlier than the start date.'; end if;
  if p_progress is null or p_progress < 0 or p_progress > 100 then raise exception 'Progress must be between 0 and 100.'; end if;
  if p_member_ids is null or cardinality(p_member_ids) = 0 then raise exception 'Choose at least one participating member.'; end if;
  if exists (select 1 from unnest(p_member_ids) id where id is null) then raise exception 'Invalid member assignment.'; end if;
  if (select count(distinct id) from unnest(p_member_ids) id) <> cardinality(p_member_ids) then raise exception 'Duplicate member assignments are not allowed.'; end if;

  if exists (
    select 1
    from unnest(p_member_ids) id
    where not exists (
      select 1 from public.project_members pm
      where pm.project_id = p_project_id and pm.member_id = id
    )
    and not exists (
      select 1 from public.profiles p
      where p.id = id and p.status = 'active'
    )
  ) then raise exception 'Only active house members can be newly assigned to a project.'; end if;

  v_progress := case when p_completed or p_progress >= 100 then 100 else p_progress end;
  update public.projects
  set song_name = trim(p_song_name),
      start_date = p_start_date,
      deadline = p_deadline,
      progress = v_progress,
      completed = p_completed or p_progress >= 100
  where id = p_project_id;

  delete from public.project_members
  where project_id = p_project_id
    and not (member_id = any(p_member_ids));

  insert into public.project_members (project_id, member_id)
  select p_project_id, id
  from unnest(p_member_ids) id
  on conflict (project_id, member_id) do nothing;

  return public.get_project(p_project_id);
end;
$$;

create or replace function public.delete_project(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_house_permission('projects', 'delete') then
    raise exception 'You are not authorized to delete projects.';
  end if;
  if not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'This project no longer exists.';
  end if;
  delete from public.projects where id = p_project_id;
end;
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
      select jsonb_agg(pm.member_id order by pm.member_id)
      from public.project_members pm
      where pm.project_id = p.id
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

revoke all on function public.list_projects() from public, anon;
revoke all on function public.create_project(text, date, date, integer, boolean, uuid[]) from public, anon;
revoke all on function public.update_project(uuid, text, date, date, integer, boolean, uuid[]) from public, anon;
revoke all on function public.delete_project(uuid) from public, anon;
revoke all on function public.get_project(uuid) from public, anon;
grant execute on function public.list_projects() to authenticated;
grant execute on function public.create_project(text, date, date, integer, boolean, uuid[]) to authenticated;
grant execute on function public.update_project(uuid, text, date, date, integer, boolean, uuid[]) to authenticated;
grant execute on function public.delete_project(uuid) to authenticated;
grant execute on function public.get_project(uuid) to authenticated;
