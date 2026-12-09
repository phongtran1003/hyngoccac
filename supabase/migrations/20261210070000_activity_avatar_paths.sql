drop policy if exists "House members can view artist avatars" on storage.objects;
create policy "House members can view artist avatars"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and name like 'artists/%'
    and (
      public.has_house_permission('dashboard', 'view')
      or public.has_house_permission('members', 'view')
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
      public.has_house_permission('dashboard', 'view')
      or public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
      or exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.avatar_url = storage.objects.name
      )
    )
  );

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
  ) or exists (
    select 1 from public.activity_logs l where l.actor_avatar_url_snapshot = p_avatar_path
  );
end;
$$;

notify pgrst, 'reload schema';
