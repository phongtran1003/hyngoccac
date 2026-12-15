insert into public.role_permissions (role_id, page_key, action_key)
values
  ('qtv', 'projects', 'create'),
  ('qtv', 'projects', 'edit')
on conflict (role_id, page_key, action_key) do nothing;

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
begin
  if not public.is_house_admin() then
    raise exception 'Only an active Admin can manage permissions.';
  end if;
  if p_role_id is null or p_role_id not in ('member', 'qtv') then
    raise exception 'Only Member and QTV permissions can be edited.';
  end if;
  if jsonb_typeof(p_permissions) is distinct from 'array' then
    raise exception 'Role permissions must be an array.';
  end if;

  if (
    p_role_id = 'member'
    and exists (
      select 1
      from jsonb_array_elements(p_permissions) as permission(value)
      where permission.value ->> 'page' = 'members'
        and permission.value ->> 'action' in ('deactivate', 'assign_role')
    )
  ) or (
    p_role_id = 'qtv'
    and exists (
      select 1
      from jsonb_array_elements(p_permissions) as permission(value)
      where permission.value ->> 'page' = 'members'
        and permission.value ->> 'action' in ('edit', 'deactivate', 'assign_role')
    )
  ) then
    raise exception 'Only an Admin can edit members, change member status, or assign roles.';
  end if;

  select r.name
  into role_name
  from public.roles r
  where r.id = p_role_id
  for update;

  if not found then
    raise exception 'Role not found.';
  end if;
  if p_name is distinct from role_name then
    raise exception 'Application role names are fixed.';
  end if;

  delete from public.role_permissions where role_id = p_role_id;
  insert into public.role_permissions (role_id, page_key, action_key)
  select distinct
    p_role_id,
    permission.value ->> 'page',
    permission.value ->> 'action'
  from jsonb_array_elements(p_permissions) as permission(value);

  return p_role_id;
end;
$$;

revoke all on function public.save_house_role(text, text, jsonb) from public, anon;
grant execute on function public.save_house_role(text, text, jsonb) to authenticated;
