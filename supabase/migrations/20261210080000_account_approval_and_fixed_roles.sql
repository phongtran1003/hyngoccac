do $$
declare
  approval_column_exists boolean;
begin
  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'approval_status'
  )
  into approval_column_exists;

  alter table public.profiles
    add column if not exists approval_status text not null default 'pending',
    add column if not exists approved_at timestamptz,
    add column if not exists approved_by uuid references auth.users (id) on delete set null,
    add column if not exists rejected_at timestamptz,
    add column if not exists rejected_by uuid references auth.users (id) on delete set null,
    add column if not exists rejection_reason text;

  if not approval_column_exists then
    update public.profiles
    set approval_status = 'approved',
        approved_at = coalesce(approved_at, created_at),
        rejected_at = null,
        rejected_by = null,
        rejection_reason = null;
  end if;
end;
$$;

alter table public.profiles
  alter column approval_status set default 'pending';

alter table public.profiles
  drop constraint if exists profiles_approval_status_check,
  add constraint profiles_approval_status_check
    check (approval_status in ('pending', 'approved', 'rejected')),
  drop constraint if exists profiles_rejection_reason_check,
  add constraint profiles_rejection_reason_check
    check (rejection_reason is null or length(rejection_reason) <= 500);

create index if not exists profiles_approval_status_created_idx
  on public.profiles (approval_status, created_at desc);

update public.profiles
set role = 'member'
where role not in ('admin', 'member', 'qtv');

delete from public.roles
where id not in ('admin', 'member', 'qtv');

update public.roles
set is_system_admin = false
where id <> 'admin';

insert into public.roles (id, name, is_system_admin)
values
  ('admin', 'Admin', true),
  ('member', 'Member', false),
  ('qtv', 'QTV', false)
on conflict (id) do update
set name = excluded.name,
    is_system_admin = excluded.is_system_admin;

delete from public.role_permissions
where role_id in ('member', 'qtv');

insert into public.role_permissions (role_id, page_key, action_key)
values
  ('member', 'dashboard', 'view'),
  ('member', 'projects', 'view'),
  ('member', 'members', 'view'),
  ('member', 'settings', 'view'),
  ('member', 'settings', 'edit'),
  ('qtv', 'dashboard', 'view'),
  ('qtv', 'projects', 'view'),
  ('qtv', 'members', 'view'),
  ('qtv', 'settings', 'view'),
  ('qtv', 'settings', 'edit');

delete from public.role_permissions
where role_id <> 'admin'
  and page_key = 'members'
  and action_key in ('deactivate', 'assign_role');

create table if not exists public.profile_admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  target_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('approved', 'rejected', 'role_changed', 'status_changed')),
  previous_value text,
  new_value text,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists profile_admin_audit_target_created_idx
  on public.profile_admin_audit (target_id, created_at desc);

alter table public.profile_admin_audit enable row level security;
revoke all on public.profile_admin_audit from anon, authenticated;
grant select on public.profile_admin_audit to authenticated;

drop policy if exists "Admins can view profile admin audit" on public.profile_admin_audit;
create policy "Admins can view profile admin audit"
  on public.profile_admin_audit
  for select
  to authenticated
  using ((select public.is_house_admin()));

create or replace function public.account_access_is_enabled(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = p_user_id
      and p.status = 'active'
      and p.approval_status = 'approved'
      and u.email_confirmed_at is not null
  );
$$;

create or replace function public.is_house_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_access_is_enabled((select auth.uid()))
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'admin'
    );
$$;

create or replace function public.is_approval_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_access_is_enabled((select auth.uid()))
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('admin', 'qtv')
    );
$$;

create or replace function public.has_house_permission(p_page text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_access_is_enabled((select auth.uid()))
    and (
      public.is_house_admin()
      or exists (
        select 1
        from public.profiles p
        join public.role_permissions rp on rp.role_id = p.role
        where p.id = (select auth.uid())
          and rp.page_key = p_page
          and rp.action_key = p_action
          and not (
            p.role <> 'admin'
            and p_page = 'members'
            and p_action in ('deactivate', 'assign_role')
          )
          and not (
            p.role = 'qtv'
            and p_page = 'members'
            and p_action = 'edit'
          )
      )
    );
$$;

revoke all on function public.account_access_is_enabled(uuid) from public, anon;
revoke all on function public.is_house_admin() from public, anon;
revoke all on function public.is_approval_manager() from public, anon;
revoke all on function public.has_house_permission(text, text) from public, anon;
grant execute on function public.is_house_admin() to authenticated;
grant execute on function public.is_approval_manager() to authenticated;
grant execute on function public.has_house_permission(text, text) to authenticated;

drop policy if exists "Authenticated members can view profiles" on public.profiles;
drop policy if exists "Members can view own profile and Admins can view profiles" on public.profiles;
create policy "Members can view own profile and Admins can view profiles"
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select public.is_house_admin())
  );

drop policy if exists "Members can update permitted profiles" on public.profiles;
create policy "Members can update permitted profiles"
  on public.profiles
  for update
  to authenticated
  using (
    (select auth.uid()) = id
    or (select public.is_house_admin())
  )
  with check (
    (select auth.uid()) = id
    or (select public.is_house_admin())
  );

drop policy if exists "Authenticated users can view roles" on public.roles;
drop policy if exists "Approved members can view roles" on public.roles;
create policy "Approved members can view roles"
  on public.roles
  for select
  to authenticated
  using ((select public.has_house_permission('members', 'view')));

drop policy if exists "Admins can create roles" on public.roles;
drop policy if exists "Admins can update roles" on public.roles;
drop policy if exists "Admins can delete roles" on public.roles;

drop policy if exists "Authenticated users can view role permissions" on public.role_permissions;
drop policy if exists "Admins can view role permissions" on public.role_permissions;
create policy "Admins can view role permissions"
  on public.role_permissions
  for select
  to authenticated
  using ((select public.is_house_admin()));

create or replace function public.enforce_profile_write_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if (select auth.uid()) is null then
    raise exception 'Authentication is required to update a profile.';
  end if;

  if new.id is distinct from old.id
    or new.created_at is distinct from old.created_at
    or new.joined_at is distinct from old.joined_at then
    raise exception 'Profile identity and join date cannot be changed.';
  end if;

  if new.role is distinct from old.role
    or new.status is distinct from old.status
    or new.approval_status is distinct from old.approval_status
    or new.approved_at is distinct from old.approved_at
    or new.approved_by is distinct from old.approved_by
    or new.rejected_at is distinct from old.rejected_at
    or new.rejected_by is distinct from old.rejected_by
    or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Use an authorized account-management action to change role, status, or approval.';
  end if;

  if old.id <> (select auth.uid())
    and not public.has_house_permission('members', 'edit') then
    raise exception 'You are not authorized to update this profile.';
  end if;

  if old.id = (select auth.uid())
    and (
      new.username is distinct from old.username
      or new.stage_name is distinct from old.stage_name
      or new.avatar_url is distinct from old.avatar_url
      or new.artist_id is distinct from old.artist_id
    )
    and not public.has_house_permission('settings', 'edit') then
    raise exception 'Your role cannot edit personal profile details.';
  end if;

  if old.id <> (select auth.uid())
    and (
      new.username is distinct from old.username
      or new.stage_name is distinct from old.stage_name
      or new.avatar_url is distinct from old.avatar_url
      or new.artist_id is distinct from old.artist_id
    )
    and not public.has_house_permission('members', 'edit') then
    raise exception 'You are not authorized to edit member profile details.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_profile_write_permissions() from public, anon, authenticated;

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
    'is_admin', r.is_system_admin and public.account_access_is_enabled(p.id),
    'avatar_url', p.avatar_url,
    'status', p.status,
    'approval_status', p.approval_status,
    'rejection_reason', p.rejection_reason,
    'email_verified', u.email_confirmed_at is not null,
    'permissions', case when public.account_access_is_enabled(p.id) then coalesce((
        select jsonb_agg(jsonb_build_object('page', rp.page_key, 'action', rp.action_key))
        from public.role_permissions rp
        where rp.role_id = p.role
      ), '[]'::jsonb) else '[]'::jsonb end
  )
  from public.profiles p
  join public.roles r on r.id = p.role
  join auth.users u on u.id = p.id
  where p.id = (select auth.uid());
$$;

create or replace function public.list_pending_account_approvals()
returns table (
  id uuid,
  username text,
  stage_name text,
  email text,
  email_verified boolean,
  role text,
  status text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_approval_manager() then
    raise exception 'Only an active Admin or QTV can review account registrations.';
  end if;

  return query
    select
      p.id,
      p.username,
      p.stage_name,
      u.email::text,
      u.email_confirmed_at is not null,
      p.role,
      p.status,
      p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.approval_status = 'pending'
    order by p.created_at asc;
end;
$$;

create or replace function public.approve_member_account(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.profiles%rowtype;
  target_email_verified boolean;
begin
  if not public.is_approval_manager() then
    raise exception 'Only an active Admin or QTV can approve registrations.';
  end if;

  if p_member_id = (select auth.uid()) then
    raise exception 'You cannot approve your own account.';
  end if;

  select p.*
  into target
  from public.profiles p
  where p.id = p_member_id
  for update;

  if not found then
    raise exception 'The account no longer exists.';
  end if;
  select u.email_confirmed_at is not null
  into target_email_verified
  from auth.users u
  where u.id = target.id;

  if target.approval_status <> 'pending' then
    raise exception 'This account is no longer awaiting approval.';
  end if;
  if target_email_verified is distinct from true then
    raise exception 'The member must verify their email before approval.';
  end if;
  if (select auth.uid()) is distinct from target.id
    and (select role from public.profiles where id = (select auth.uid())) = 'qtv'
    and target.role = 'admin' then
    raise exception 'QTV cannot change an Admin account.';
  end if;

  update public.profiles
  set approval_status = 'approved',
      approved_at = now(),
      approved_by = (select auth.uid()),
      rejected_at = null,
      rejected_by = null,
      rejection_reason = null
  where id = target.id;

  insert into public.profile_admin_audit (actor_id, target_id, action, previous_value, new_value)
  values ((select auth.uid()), target.id, 'approved', target.approval_status, 'approved');
end;
$$;

create or replace function public.reject_member_account(p_member_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.profiles%rowtype;
  rejection text := nullif(trim(p_reason), '');
begin
  if not public.is_approval_manager() then
    raise exception 'Only an active Admin or QTV can reject registrations.';
  end if;

  if p_member_id = (select auth.uid()) then
    raise exception 'You cannot reject your own account.';
  end if;
  if rejection is not null and length(rejection) > 500 then
    raise exception 'The rejection reason cannot exceed 500 characters.';
  end if;

  select p.*
  into target
  from public.profiles p
  where p.id = p_member_id
  for update;

  if not found then
    raise exception 'The account no longer exists.';
  end if;
  if target.approval_status <> 'pending' then
    raise exception 'This account is no longer awaiting approval.';
  end if;
  if (select role from public.profiles where id = (select auth.uid())) = 'qtv'
    and target.role = 'admin' then
    raise exception 'QTV cannot change an Admin account.';
  end if;

  update public.profiles
  set approval_status = 'rejected',
      rejected_at = now(),
      rejected_by = (select auth.uid()),
      rejection_reason = rejection,
      approved_at = null,
      approved_by = null
  where id = target.id;

  insert into public.profile_admin_audit (actor_id, target_id, action, previous_value, new_value, reason)
  values ((select auth.uid()), target.id, 'rejected', target.approval_status, 'rejected', rejection);
end;
$$;

create or replace function public.update_member_profile(
  p_member_id uuid,
  p_username text,
  p_stage_name text,
  p_artist_id uuid,
  p_avatar_url text,
  p_role text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.profiles%rowtype;
  username_value text := lower(trim(p_username));
  stage_name_value text := trim(p_stage_name);
begin
  if not public.account_access_is_enabled((select auth.uid())) then
    raise exception 'An active, verified, approved account is required.';
  end if;
  if username_value is null or username_value = ''
    or stage_name_value is null or stage_name_value = '' then
    raise exception 'Username and stage name are required.';
  end if;
  if p_role is null or p_role not in ('admin', 'qtv', 'member') then
    raise exception 'Choose one of the supported account roles.';
  end if;
  if p_status is null or p_status not in ('active', 'inactive') then
    raise exception 'Choose a supported account status.';
  end if;

  select p.*
  into target
  from public.profiles p
  where p.id = p_member_id
  for update;

  if not found then
    raise exception 'The member no longer exists.';
  end if;

  if target.id = (select auth.uid()) then
    if not public.has_house_permission('settings', 'edit') then
      raise exception 'Your role cannot edit personal profile details.';
    end if;
    if p_role is distinct from target.role
      or p_status is distinct from target.status
      or p_artist_id is distinct from target.artist_id then
      raise exception 'You cannot change your own role, status, or artist mapping.';
    end if;
  else
    if not public.has_house_permission('members', 'edit') then
      raise exception 'You are not authorized to edit this member.';
    end if;
    if (p_role is distinct from target.role or p_status is distinct from target.status)
      and not public.is_house_admin() then
      raise exception 'Only an Admin can change member roles or status.';
    end if;
  end if;

  if p_role is distinct from target.role and target.id = (select auth.uid()) then
    raise exception 'You cannot change your own role.';
  end if;

  if p_status is distinct from target.status and target.id = (select auth.uid()) then
    raise exception 'You cannot change your own status.';
  end if;

  if target.role = 'admin'
    and target.status = 'active'
    and (p_role <> 'admin' or p_status <> 'active')
  then
    perform pg_advisory_xact_lock(814223, 1);
    if (
      select count(*)
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.role = 'admin'
        and p.status = 'active'
        and p.approval_status = 'approved'
        and u.email_confirmed_at is not null
    ) <= 1 then
      raise exception 'The last active Admin cannot be demoted or deactivated.';
    end if;
  end if;

  update public.profiles
  set username = username_value,
      stage_name = stage_name_value,
      artist_id = p_artist_id,
      avatar_url = p_avatar_url,
      role = p_role,
      status = p_status
  where id = target.id;

  if p_role is distinct from target.role then
    insert into public.profile_admin_audit (actor_id, target_id, action, previous_value, new_value)
    values ((select auth.uid()), target.id, 'role_changed', target.role, p_role);
  end if;

  if p_status is distinct from target.status then
    insert into public.profile_admin_audit (actor_id, target_id, action, previous_value, new_value)
    values ((select auth.uid()), target.id, 'status_changed', target.status, p_status);
  end if;
end;
$$;

create or replace function public.set_member_status(p_member_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.profiles%rowtype;
begin
  if not public.is_house_admin() then
    raise exception 'Only an active Admin can change member status.';
  end if;
  if p_status is null or p_status not in ('active', 'inactive') then
    raise exception 'Choose a supported account status.';
  end if;
  if p_member_id = (select auth.uid()) then
    raise exception 'You cannot change your own status.';
  end if;

  select p.*
  into target
  from public.profiles p
  where p.id = p_member_id
  for update;

  if not found then
    raise exception 'The member no longer exists.';
  end if;
  if target.role = 'admin'
    and target.status = 'active'
    and p_status = 'inactive'
  then
    perform pg_advisory_xact_lock(814223, 1);
    if (
      select count(*)
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.role = 'admin'
        and p.status = 'active'
        and p.approval_status = 'approved'
        and u.email_confirmed_at is not null
    ) <= 1 then
      raise exception 'The last active Admin cannot be deactivated.';
    end if;
  end if;

  if target.status is distinct from p_status then
    update public.profiles set status = p_status where id = target.id;
    insert into public.profile_admin_audit (actor_id, target_id, action, previous_value, new_value)
    values ((select auth.uid()), target.id, 'status_changed', target.status, p_status);
  end if;
end;
$$;

create or replace function public.list_assignable_roles()
returns table (id text, name text, is_system_admin boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_house_admin() then
    raise exception 'Only an active Admin can assign member roles.';
  end if;

  return query
    select r.id, r.name, r.is_system_admin
    from public.roles r
    where r.id in ('admin', 'qtv', 'member')
    order by case r.id when 'admin' then 1 when 'qtv' then 2 else 3 end;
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
    raise exception 'Only an active Admin can manage permissions.';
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
    where r.id in ('admin', 'qtv', 'member')
    group by r.id, r.name, r.is_system_admin
    order by case r.id when 'admin' then 1 when 'qtv' then 2 else 3 end;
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
  role_name text;
  saved_role_id text;
begin
  if not public.is_house_admin() then
    raise exception 'Only an active Admin can manage permissions.';
  end if;
  if p_role_id is distinct from 'member' then
    raise exception 'Only the fixed Member role permissions can be edited.';
  end if;
  if jsonb_typeof(p_permissions) is distinct from 'array' then
    raise exception 'Role permissions must be an array.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_permissions) as permission(value)
    where permission.value ->> 'page' = 'members'
      and permission.value ->> 'action' in ('deactivate', 'assign_role')
  ) then
    raise exception 'Only an Admin can change member status or assign roles.';
  end if;

  select r.name into role_name
  from public.roles r
  where r.id = 'member';
  if p_name is distinct from role_name then
    raise exception 'Application role names are fixed.';
  end if;

  delete from public.role_permissions where role_id = 'member';
  insert into public.role_permissions (role_id, page_key, action_key)
  select distinct
    'member',
    permission.value ->> 'page',
    permission.value ->> 'action'
  from jsonb_array_elements(p_permissions) as permission(value);

  saved_role_id := 'member';
  return saved_role_id;
end;
$$;

drop function if exists public.delete_house_role(text);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id,
    username,
    stage_name,
    role,
    status,
    approval_status
  )
  values (
    new.id,
    lower(new.raw_user_meta_data ->> 'username'),
    new.raw_user_meta_data ->> 'stage_name',
    'member',
    'active',
    'pending'
  );
  return new;
end;
$$;

revoke all on function public.get_current_app_profile() from public, anon;
revoke all on function public.list_pending_account_approvals() from public, anon;
revoke all on function public.approve_member_account(uuid) from public, anon;
revoke all on function public.reject_member_account(uuid, text) from public, anon;
revoke all on function public.update_member_profile(uuid, text, text, uuid, text, text, text) from public, anon;
revoke all on function public.set_member_status(uuid, text) from public, anon;
revoke all on function public.list_assignable_roles() from public, anon;
revoke all on function public.list_roles_with_permissions() from public, anon;
revoke all on function public.save_house_role(text, text, jsonb) from public, anon;
grant execute on function public.get_current_app_profile() to authenticated;
grant execute on function public.list_pending_account_approvals() to authenticated;
grant execute on function public.approve_member_account(uuid) to authenticated;
grant execute on function public.reject_member_account(uuid, text) to authenticated;
grant execute on function public.update_member_profile(uuid, text, text, uuid, text, text, text) to authenticated;
grant execute on function public.set_member_status(uuid, text) to authenticated;
grant execute on function public.list_assignable_roles() to authenticated;
grant execute on function public.list_roles_with_permissions() to authenticated;
grant execute on function public.save_house_role(text, text, jsonb) to authenticated;
