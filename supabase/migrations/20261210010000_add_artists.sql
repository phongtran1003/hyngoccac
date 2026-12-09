create table if not exists public.artists (
  id uuid primary key default gen_random_uuid(),
  stage_name text not null check (length(trim(stage_name)) > 0),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists artists_status_idx on public.artists(status);
create index if not exists artists_stage_name_idx on public.artists(lower(stage_name));

insert into public.artists (id, stage_name, status, created_at)
select p.id, p.stage_name, p.status, p.created_at
from public.profiles p
on conflict (id) do nothing;

alter table public.profiles
  add column if not exists artist_id uuid unique references public.artists(id) on delete set null;

update public.profiles
set artist_id = id
where artist_id is null;

alter table public.project_members
  drop constraint if exists project_members_member_id_fkey;
drop index if exists public.project_members_member_id_idx;
alter table public.project_members rename column member_id to artist_id;
alter table public.project_members
  add constraint project_members_artist_id_fkey
  foreign key (artist_id) references public.artists(id) on delete restrict;
create index if not exists project_members_artist_id_idx on public.project_members(artist_id);

drop policy if exists "Project creators can assign active members" on public.project_members;
drop policy if exists "Project editors can update assignments" on public.project_members;
drop policy if exists "Project editors can remove assignments" on public.project_members;
create policy "Project creators can assign active artists"
  on public.project_members for insert to authenticated
  with check (
    (
      public.has_house_permission('projects', 'create')
      or public.has_house_permission('projects', 'edit')
    )
    and exists (
      select 1 from public.artists a
      where a.id = artist_id and a.status = 'active'
    )
  );
create policy "Project editors can update artist assignments"
  on public.project_members for update to authenticated
  using (public.has_house_permission('projects', 'edit'))
  with check (
    public.has_house_permission('projects', 'edit')
    and exists (
      select 1 from public.artists a
      where a.id = artist_id and a.status = 'active'
    )
  );
create policy "Project editors can remove artist assignments"
  on public.project_members for delete to authenticated
  using (public.has_house_permission('projects', 'edit'));

alter table public.artists enable row level security;
drop policy if exists "House members can view artists" on public.artists;
create policy "House members can view artists"
  on public.artists for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
    )
  );
drop policy if exists "House managers can create artists" on public.artists;
create policy "House managers can create artists"
  on public.artists for insert to authenticated
  with check (
    public.has_house_permission('members', 'edit')
    and (created_by is null or created_by = (select auth.uid()))
  );
drop policy if exists "House managers can update artists" on public.artists;
create policy "House managers can update artists"
  on public.artists for update to authenticated
  using (
    public.has_house_permission('members', 'edit')
    or public.has_house_permission('members', 'deactivate')
  )
  with check (
    public.has_house_permission('members', 'edit')
    or public.has_house_permission('members', 'deactivate')
  );
grant select, insert, update on public.artists to authenticated;

create or replace function public.set_artists_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_artists_updated_at on public.artists;
create trigger set_artists_updated_at
  before update on public.artists
  for each row execute function public.set_artists_updated_at();

create or replace function public.enforce_profile_artist_mapping()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.artist_id is distinct from old.artist_id
    and not public.has_house_permission('members', 'edit') then
    raise exception 'You are not authorized to map this account to an artist.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_profile_artist_mapping on public.profiles;
create trigger enforce_profile_artist_mapping
  before update of artist_id on public.profiles
  for each row execute function public.enforce_profile_artist_mapping();

create or replace function public.enforce_artist_write_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
    or new.created_at is distinct from old.created_at
    or new.created_by is distinct from old.created_by then
    raise exception 'Artist identity and creation data cannot be changed.';
  end if;
  if new.stage_name is distinct from old.stage_name
    and not public.has_house_permission('members', 'edit') then
    raise exception 'You are not authorized to rename artists.';
  end if;
  if new.status is distinct from old.status
    and not (
      public.has_house_permission('members', 'edit')
      or public.has_house_permission('members', 'deactivate')
    ) then
    raise exception 'You are not authorized to change artist status.';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_artist_write_permissions() from public, anon, authenticated;
drop trigger if exists enforce_artist_write_permissions on public.artists;
create trigger enforce_artist_write_permissions
  before update on public.artists
  for each row execute function public.enforce_artist_write_permissions();

drop function if exists public.list_member_directory();
create function public.list_member_directory()
returns table (
  id uuid,
  username text,
  stage_name text,
  email text,
  role text,
  role_name text,
  status text,
  joined_at timestamptz,
  avatar_url text,
  artist_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.username,
    p.stage_name,
    coalesce(u.email, ''),
    p.role,
    r.name,
    p.status,
    p.joined_at,
    p.avatar_url,
    p.artist_id
  from public.profiles p
  join auth.users u on u.id = p.id
  join public.roles r on r.id = p.role
  where (select auth.uid()) is not null
    and public.has_house_permission('members', 'view')
  order by p.joined_at desc;
$$;

create or replace function public.list_artists()
returns table (
  id uuid,
  stage_name text,
  status text,
  username text,
  avatar_url text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.stage_name, a.status, p.username, p.avatar_url, a.created_at
  from public.artists a
  left join public.profiles p on p.artist_id = a.id
  where (select auth.uid()) is not null
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
    )
  order by a.stage_name, a.id;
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
  if p_member_ids is null or cardinality(p_member_ids) = 0 then raise exception 'Choose at least one participating artist.'; end if;
  if exists (select 1 from unnest(p_member_ids) as assigned(artist_id) where assigned.artist_id is null) then raise exception 'Invalid artist assignment.'; end if;
  if (select count(distinct assigned.artist_id) from unnest(p_member_ids) as assigned(artist_id)) <> cardinality(p_member_ids) then raise exception 'Duplicate artist assignments are not allowed.'; end if;
  if exists (
    select 1 from unnest(p_member_ids) as assigned(artist_id)
    where not exists (select 1 from public.artists a where a.id = assigned.artist_id and a.status = 'active')
  ) then raise exception 'Only active artists can be newly assigned to a project.'; end if;

  v_progress := case when p_completed or p_progress >= 100 then 100 else p_progress end;
  insert into public.projects (song_name, start_date, deadline, progress, completed, created_by)
  values (
    trim(p_song_name), p_start_date, p_deadline, v_progress,
    p_completed or p_progress >= 100, (select auth.uid())
  )
  returning * into v_project;

  insert into public.project_members (project_id, artist_id)
  select v_project.id, assigned.artist_id
  from unnest(p_member_ids) as assigned(artist_id);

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
  if p_member_ids is null or cardinality(p_member_ids) = 0 then raise exception 'Choose at least one participating artist.'; end if;
  if exists (select 1 from unnest(p_member_ids) as assigned(artist_id) where assigned.artist_id is null) then raise exception 'Invalid artist assignment.'; end if;
  if (select count(distinct assigned.artist_id) from unnest(p_member_ids) as assigned(artist_id)) <> cardinality(p_member_ids) then raise exception 'Duplicate artist assignments are not allowed.'; end if;
  if exists (
    select 1 from unnest(p_member_ids) as assigned(artist_id)
    where not exists (
      select 1 from public.project_members pm
      where pm.project_id = p_project_id and pm.artist_id = assigned.artist_id
    )
    and not exists (select 1 from public.artists a where a.id = assigned.artist_id and a.status = 'active')
  ) then raise exception 'Only active artists can be newly assigned to a project.'; end if;

  v_progress := case when p_completed or p_progress >= 100 then 100 else p_progress end;
  update public.projects
  set song_name = trim(p_song_name),
      start_date = p_start_date,
      deadline = p_deadline,
      progress = v_progress,
      completed = p_completed or p_progress >= 100
  where id = p_project_id;

  delete from public.project_members
  where project_id = p_project_id and not (artist_id = any(p_member_ids));
  insert into public.project_members (project_id, artist_id)
  select p_project_id, assigned.artist_id
  from unnest(p_member_ids) as assigned(artist_id)
  where not exists (
    select 1
    from public.project_members pm
    where pm.project_id = p_project_id and pm.artist_id = assigned.artist_id
  )
  on conflict (project_id, artist_id) do nothing;

  return public.get_project(p_project_id);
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
      select jsonb_agg(pm.artist_id order by pm.artist_id)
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

revoke all on function public.list_artists() from public, anon;
grant execute on function public.list_artists() to authenticated;
revoke all on function public.list_member_directory() from public, anon;
grant execute on function public.list_member_directory() to authenticated;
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
