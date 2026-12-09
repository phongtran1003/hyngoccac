create table public.roles (
  id text primary key,
  name text not null unique,
  is_system_admin boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.roles (id, name, is_system_admin)
values
  ('admin', 'Admin', true),
  ('member', 'Member', false);

create unique index roles_single_system_admin_idx
  on public.roles (is_system_admin)
  where is_system_admin;

alter table public.profiles
  drop constraint if exists profiles_role_check,
  add constraint profiles_role_fkey
    foreign key (role) references public.roles (id) on update restrict on delete restrict;

create table public.role_permissions (
  role_id text not null references public.roles (id) on delete cascade,
  page_key text not null,
  action_key text not null,
  created_at timestamptz not null default now(),
  primary key (role_id, page_key, action_key),
  constraint role_permissions_page_action_check check (
    (page_key = 'dashboard' and action_key = 'view')
    or (page_key in ('projects', 'votes') and action_key in ('view', 'create', 'edit', 'delete'))
    or (page_key = 'members' and action_key in ('view', 'edit', 'deactivate', 'assign_role'))
    or (page_key = 'settings' and action_key in ('view', 'edit'))
  )
);

insert into public.role_permissions (role_id, page_key, action_key)
values
  ('admin', 'dashboard', 'view'),
  ('admin', 'projects', 'view'),
  ('admin', 'projects', 'create'),
  ('admin', 'projects', 'edit'),
  ('admin', 'projects', 'delete'),
  ('admin', 'members', 'view'),
  ('admin', 'members', 'edit'),
  ('admin', 'members', 'deactivate'),
  ('admin', 'members', 'assign_role'),
  ('admin', 'votes', 'view'),
  ('admin', 'votes', 'create'),
  ('admin', 'votes', 'edit'),
  ('admin', 'votes', 'delete'),
  ('admin', 'settings', 'view'),
  ('admin', 'settings', 'edit'),
  ('member', 'dashboard', 'view'),
  ('member', 'projects', 'view'),
  ('member', 'members', 'view'),
  ('member', 'votes', 'view'),
  ('member', 'settings', 'view'),
  ('member', 'settings', 'edit');

alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;

create or replace function public.is_house_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.status = 'active'
  );
$$;

create or replace function public.has_house_permission(p_page text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_house_admin() or exists (
    select 1
    from public.profiles p
    join public.role_permissions rp on rp.role_id = p.role
    where p.id = (select auth.uid())
      and p.status = 'active'
      and rp.page_key = p_page
      and rp.action_key = p_action
  );
$$;

revoke all on function public.is_house_admin() from public, anon;
revoke all on function public.has_house_permission(text, text) from public, anon;
grant execute on function public.is_house_admin() to authenticated;
grant execute on function public.has_house_permission(text, text) to authenticated;

create or replace function public.enforce_profile_write_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
      or new.created_at is distinct from old.created_at
      or new.joined_at is distinct from old.joined_at then
      raise exception 'Profile identity and join date cannot be changed.';
    end if;

    if not public.is_house_admin() then
      if (select auth.uid()) is null then
        raise exception 'Authentication is required to update a profile.';
      end if;

      if old.id <> (select auth.uid())
        and not public.has_house_permission('members', 'edit')
        and not public.has_house_permission('members', 'deactivate')
        and not public.has_house_permission('members', 'assign_role') then
        raise exception 'You are not authorized to update this profile.';
      end if;

      if old.id <> (select auth.uid())
        and (
          new.username is distinct from old.username
          or new.stage_name is distinct from old.stage_name
          or new.avatar_url is distinct from old.avatar_url
        )
        and not public.has_house_permission('members', 'edit') then
        raise exception 'You are not authorized to edit member profile details.';
      end if;

      if old.id = (select auth.uid())
        and (
          new.username is distinct from old.username
          or new.stage_name is distinct from old.stage_name
          or new.avatar_url is distinct from old.avatar_url
        )
        and not public.has_house_permission('settings', 'edit') then
        raise exception 'Your role cannot edit personal profile details.';
      end if;

      if new.role is distinct from old.role then
        if old.id = (select auth.uid()) then
          raise exception 'Members cannot change their own role.';
        end if;
        if old.role = 'admin' then
          raise exception 'Only an administrator can change the system Admin role.';
        end if;
        if not public.has_house_permission('members', 'assign_role') then
          raise exception 'You are not authorized to change member roles.';
        end if;
        if new.role = 'admin' then
          raise exception 'Only an administrator can assign the Admin role.';
        end if;
      end if;

      if new.status is distinct from old.status
        and not public.has_house_permission('members', 'deactivate') then
        raise exception 'You are not authorized to change member status.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop policy if exists "Members can update permitted profiles" on public.profiles;
create policy "Members can update permitted profiles"
  on public.profiles
  for update
  to authenticated
  using (
    (select auth.uid()) = id
    or (select public.is_house_admin())
    or (select public.has_house_permission('members', 'edit'))
    or (select public.has_house_permission('members', 'deactivate'))
    or (select public.has_house_permission('members', 'assign_role'))
  )
  with check (
    (select auth.uid()) = id
    or (select public.is_house_admin())
    or (select public.has_house_permission('members', 'edit'))
    or (select public.has_house_permission('members', 'deactivate'))
    or (select public.has_house_permission('members', 'assign_role'))
  );

create policy "Authenticated users can view roles"
  on public.roles
  for select
  to authenticated
  using (true);

create policy "Admins can create roles"
  on public.roles
  for insert
  to authenticated
  with check ((select public.is_house_admin()) and not is_system_admin);

create policy "Admins can update roles"
  on public.roles
  for update
  to authenticated
  using ((select public.is_house_admin()) and not is_system_admin)
  with check ((select public.is_house_admin()) and not is_system_admin);

create policy "Admins can delete roles"
  on public.roles
  for delete
  to authenticated
  using ((select public.is_house_admin()) and not is_system_admin);

create policy "Authenticated users can view role permissions"
  on public.role_permissions
  for select
  to authenticated
  using (true);

create policy "Admins can create role permissions"
  on public.role_permissions
  for insert
  to authenticated
  with check ((select public.is_house_admin()));

create policy "Admins can update role permissions"
  on public.role_permissions
  for update
  to authenticated
  using ((select public.is_house_admin()))
  with check ((select public.is_house_admin()));

create policy "Admins can delete role permissions"
  on public.role_permissions
  for delete
  to authenticated
  using ((select public.is_house_admin()));

grant select, insert, update, delete on public.roles, public.role_permissions to authenticated;

create or replace function public.get_current_app_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'stage_name', p.stage_name,
    'role', r.id,
    'role_name', r.name,
    'is_admin', r.is_system_admin and p.status = 'active',
    'avatar_url', p.avatar_url,
    'permissions', case when p.status = 'active' then coalesce((
        select jsonb_agg(jsonb_build_object('page', rp.page_key, 'action', rp.action_key))
        from public.role_permissions rp
        where rp.role_id = p.role
      ), '[]'::jsonb) else '[]'::jsonb end
  )
  from public.profiles p
  join public.roles r on r.id = p.role
  where p.id = (select auth.uid());
$$;

create or replace function public.list_assignable_roles()
returns table (id text, name text, is_system_admin boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_house_permission('members', 'assign_role') then
    raise exception 'You are not authorized to assign member roles.';
  end if;

  return query
    select r.id, r.name, r.is_system_admin
    from public.roles r
    where public.is_house_admin() or not r.is_system_admin
    order by r.name;
end;
$$;

create or replace function public.list_roles_with_permissions()
returns table (id text, name text, is_system_admin boolean, permissions jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_house_admin() then
    raise exception 'Only an administrator can manage roles.';
  end if;

  return query
    select
      r.id,
      r.name,
      r.is_system_admin,
      coalesce(
        jsonb_agg(jsonb_build_object('page', rp.page_key, 'action', rp.action_key))
          filter (where rp.role_id is not null),
        '[]'::jsonb
      )
    from public.roles r
    left join public.role_permissions rp on rp.role_id = r.id
    group by r.id, r.name, r.is_system_admin
    order by r.is_system_admin desc, r.name;
end;
$$;

create or replace function public.save_house_role(
  p_role_id text,
  p_name text,
  p_permissions jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role_id text;
  existing_is_admin boolean;
begin
  if not public.is_house_admin() then
    raise exception 'Only an administrator can manage roles.';
  end if;
  if nullif(trim(p_name), '') is null then
    raise exception 'Role name is required.';
  end if;
  if jsonb_typeof(p_permissions) is distinct from 'array' then
    raise exception 'Role permissions must be an array.';
  end if;

  if p_role_id is null then
    target_role_id := gen_random_uuid()::text;
    insert into public.roles (id, name) values (target_role_id, trim(p_name));
  else
    select r.is_system_admin
    into existing_is_admin
    from public.roles r
    where r.id = p_role_id
    for update;
    if not found then
      raise exception 'Role not found.';
    end if;
    if existing_is_admin then
      raise exception 'The system Admin role cannot be edited.';
    end if;

    target_role_id := p_role_id;
    update public.roles set name = trim(p_name) where id = target_role_id;
    delete from public.role_permissions where role_id = target_role_id;
  end if;

  insert into public.role_permissions (role_id, page_key, action_key)
  select distinct
    target_role_id,
    permission.value ->> 'page',
    permission.value ->> 'action'
  from jsonb_array_elements(p_permissions) as permission(value);

  return target_role_id;
end;
$$;

create or replace function public.delete_house_role(p_role_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_is_admin boolean;
begin
  if not public.is_house_admin() then
    raise exception 'Only an administrator can manage roles.';
  end if;
  select r.is_system_admin into existing_is_admin
  from public.roles r
  where r.id = p_role_id;
  if not found then
    raise exception 'Role not found.';
  end if;
  if existing_is_admin then
    raise exception 'The system Admin role cannot be deleted.';
  end if;
  if exists (select 1 from public.profiles p where p.role = p_role_id) then
    raise exception 'Reassign all members to another role before deleting this role.';
  end if;

  delete from public.roles where id = p_role_id;
end;
$$;

revoke all on function public.get_current_app_profile() from public, anon;
revoke all on function public.list_assignable_roles() from public, anon;
revoke all on function public.list_roles_with_permissions() from public, anon;
revoke all on function public.save_house_role(text, text, jsonb) from public, anon;
revoke all on function public.delete_house_role(text) from public, anon;
grant execute on function public.get_current_app_profile() to authenticated;
grant execute on function public.list_assignable_roles() to authenticated;
grant execute on function public.list_roles_with_permissions() to authenticated;
grant execute on function public.save_house_role(text, text, jsonb) to authenticated;
grant execute on function public.delete_house_role(text) to authenticated;

drop function public.list_member_directory();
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
  avatar_url text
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
    p.avatar_url
  from public.profiles p
  join auth.users u on u.id = p.id
  join public.roles r on r.id = p.role
  where (select auth.uid()) is not null
    and public.has_house_permission('members', 'view')
  order by p.joined_at desc;
$$;

revoke all on function public.list_member_directory() from public, anon;
grant execute on function public.list_member_directory() to authenticated;
