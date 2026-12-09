alter table public.profiles
  add column if not exists role text not null default 'member',
  add column if not exists avatar_url text,
  add column if not exists status text not null default 'active',
  add column if not exists joined_at timestamptz;

update public.profiles
set joined_at = created_at
where joined_at is null;

alter table public.profiles
  alter column joined_at set default now(),
  alter column joined_at set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('admin', 'member'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_status_check check (status in ('active', 'inactive'));
  end if;
end;
$$;

create index if not exists profiles_joined_at_idx
  on public.profiles (joined_at desc);

create index if not exists profiles_status_idx
  on public.profiles (status);

alter table public.profiles enable row level security;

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
  );
$$;

revoke all on function public.is_house_admin() from public, anon;
grant execute on function public.is_house_admin() to authenticated;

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
      if (select auth.uid()) is null or (select auth.uid()) <> old.id then
        raise exception 'You are not authorized to update this profile.';
      end if;

      if new.role is distinct from old.role or new.status is distinct from old.status then
        raise exception 'Only administrators can change member roles or status.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_profile_write_permissions() from public, anon, authenticated;

drop trigger if exists enforce_profile_write_permissions on public.profiles;
create trigger enforce_profile_write_permissions
  before update on public.profiles
  for each row execute function public.enforce_profile_write_permissions();

drop policy if exists "Authenticated members can view profiles" on public.profiles;
create policy "Authenticated members can view profiles"
  on public.profiles
  for select
  to authenticated
  using (true);

drop policy if exists "Members can update their own profile" on public.profiles;
create policy "Members can update permitted profiles"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id or (select public.is_house_admin()))
  with check ((select auth.uid()) = id or (select public.is_house_admin()));

drop policy if exists "Admins can insert profiles" on public.profiles;
create policy "Admins can insert profiles"
  on public.profiles
  for insert
  to authenticated
  with check ((select public.is_house_admin()));

drop policy if exists "Admins can delete profiles" on public.profiles;
create policy "Admins can delete profiles"
  on public.profiles
  for delete
  to authenticated
  using ((select public.is_house_admin()));

grant select, insert, update, delete on public.profiles to authenticated;

create or replace function public.list_member_directory()
returns table (
  id uuid,
  username text,
  stage_name text,
  email text,
  role text,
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
    p.status,
    p.joined_at,
    p.avatar_url
  from public.profiles p
  join auth.users u on u.id = p.id
  where (select auth.uid()) is not null
  order by p.joined_at desc;
$$;

revoke all on function public.list_member_directory() from public, anon;
grant execute on function public.list_member_directory() to authenticated;
