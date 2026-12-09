-- Store artist avatars and synchronize linked profile references.
alter table public.artists
  add column if not exists avatar_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do nothing;

drop policy if exists "House members can view artist avatars" on storage.objects;
create policy "House members can view artist avatars"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and name like 'artists/%'
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
      or exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.avatar_url = storage.objects.name
      )
    )
  );

drop policy if exists "Restrict artist avatar reads" on storage.objects;
create policy "Restrict artist avatar reads"
  on storage.objects as restrictive for select to public
  using (
    bucket_id <> 'avatars'
    or name not like 'artists/%'
    or (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
      or exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.avatar_url = storage.objects.name
      )
    )
  );

drop policy if exists "House managers can upload artist avatars" on storage.objects;
create policy "House managers can upload artist avatars"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and name like 'artists/%'
    and (metadata ->> 'mimetype') in ('image/jpeg', 'image/png', 'image/webp')
    and coalesce((metadata ->> 'size')::bigint, 0) between 1 and 5242880
    and public.has_house_permission('members', 'edit')
  );

drop policy if exists "Restrict artist avatar uploads" on storage.objects;
create policy "Restrict artist avatar uploads"
  on storage.objects as restrictive for insert to public
  with check (
    bucket_id <> 'avatars'
    or name not like 'artists/%'
    or (
      (metadata ->> 'mimetype') in ('image/jpeg', 'image/png', 'image/webp')
      and coalesce((metadata ->> 'size')::bigint, 0) between 1 and 5242880
      and public.has_house_permission('members', 'edit')
    )
  );

drop policy if exists "House managers can delete artist avatars" on storage.objects;
create policy "House managers can delete artist avatars"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and name like 'artists/%'
    and (
      public.has_house_permission('members', 'edit')
      or public.has_house_permission('members', 'deactivate')
    )
  );

drop policy if exists "Restrict artist avatar updates" on storage.objects;
create policy "Restrict artist avatar updates"
  on storage.objects as restrictive for update to public
  using (
    bucket_id <> 'avatars'
    or name not like 'artists/%'
    or public.has_house_permission('members', 'edit')
  )
  with check (
    bucket_id <> 'avatars'
    or name not like 'artists/%'
    or public.has_house_permission('members', 'edit')
  );

drop policy if exists "Restrict artist avatar deletes" on storage.objects;
create policy "Restrict artist avatar deletes"
  on storage.objects as restrictive for delete to public
  using (
    bucket_id <> 'avatars'
    or name not like 'artists/%'
    or (
      public.has_house_permission('members', 'edit')
      or public.has_house_permission('members', 'deactivate')
    )
  );

create or replace function public.enforce_artist_avatar_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.avatar_path is not null
    and new.avatar_path !~ (
      '^artists/' || new.id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$'
    ) then
    raise exception 'Artist avatar paths must use the artists/{artist_id}/{uuid}.{jpg|png|webp} format.';
  end if;

  if tg_op = 'INSERT' then
    if new.avatar_path is not null
      and not public.has_house_permission('members', 'edit') then
      raise exception 'You are not authorized to set an artist avatar.';
    end if;
  elsif new.avatar_path is distinct from old.avatar_path
    and not public.has_house_permission('members', 'edit') then
    raise exception 'You are not authorized to change an artist avatar.';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_artist_avatar_access() from public, anon, authenticated;
drop trigger if exists enforce_artist_avatar_access on public.artists;
create trigger enforce_artist_avatar_access
  before insert or update of avatar_path on public.artists
  for each row execute function public.enforce_artist_avatar_access();

create or replace function public.sync_profile_avatar_on_artist_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avatar_path text;
  v_previous_avatar_path text;
begin
  if new.artist_id is distinct from old.artist_id and new.artist_id is not null then
    select a.avatar_path into v_avatar_path
    from public.artists a
    where a.id = new.artist_id
      and a.avatar_path is not null;

    if old.artist_id is not null then
      select a.avatar_path into v_previous_avatar_path
      from public.artists a
      where a.id = old.artist_id;
    end if;

    if v_avatar_path is not null
      and (
        new.avatar_url is null
        or new.avatar_url is not distinct from v_previous_avatar_path
        or exists (
          select 1
          from public.artists linked_avatar
          where linked_avatar.avatar_path = new.avatar_url
        )
      ) then
      new.avatar_url := v_avatar_path;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_profile_avatar_on_artist_link() from public, anon, authenticated;
drop trigger if exists sync_profile_avatar_on_artist_link on public.profiles;
create trigger sync_profile_avatar_on_artist_link
  before update of artist_id on public.profiles
  for each row execute function public.sync_profile_avatar_on_artist_link();

create or replace function public.sync_linked_profile_avatar_on_artist_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.avatar_path is distinct from old.avatar_path then
    update public.profiles p
    set avatar_url = new.avatar_path
    where p.artist_id = new.id
      and p.avatar_url is not distinct from old.avatar_path;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_linked_profile_avatar_on_artist_change() from public, anon, authenticated;
drop trigger if exists sync_linked_profile_avatar_on_artist_change on public.artists;
create trigger sync_linked_profile_avatar_on_artist_change
  after update of avatar_path on public.artists
  for each row execute function public.sync_linked_profile_avatar_on_artist_change();

create or replace function public.artist_avatar_path_is_referenced(p_avatar_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    public.has_house_permission('members', 'edit')
    or public.has_house_permission('members', 'deactivate')
  ) then
    raise exception 'You are not authorized to manage artist avatars.';
  end if;
  if p_avatar_path is null or p_avatar_path not like 'artists/%' then
    raise exception 'The artist avatar path is invalid.';
  end if;

  return exists (
    select 1 from public.artists a where a.avatar_path = p_avatar_path
  ) or exists (
    select 1 from public.profiles p where p.avatar_url = p_avatar_path
  );
end;
$$;

revoke all on function public.artist_avatar_path_is_referenced(text) from public, anon;
grant execute on function public.artist_avatar_path_is_referenced(text) to authenticated;

drop function if exists public.list_artists();
create function public.list_artists()
returns table (
  id uuid,
  stage_name text,
  status text,
  username text,
  account_id uuid,
  account_stage_name text,
  account_avatar_url text,
  avatar_path text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    a.id,
    a.stage_name,
    a.status,
    p.username,
    p.id,
    p.stage_name,
    p.avatar_url,
    a.avatar_path,
    a.created_at
  from public.artists a
  left join public.profiles p on p.artist_id = a.id
  where (select auth.uid()) is not null
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
    )
  order by a.stage_name, a.id;
$$;

revoke all on function public.list_artists() from public, anon;
grant execute on function public.list_artists() to authenticated;

notify pgrst, 'reload schema';
