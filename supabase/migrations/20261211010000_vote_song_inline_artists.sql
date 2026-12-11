create or replace function public.create_vote_song_with_artists(
  p_month_id uuid,
  p_title text,
  p_original_title text,
  p_cover_url text,
  p_song_url text,
  p_original_artist text,
  p_vote_date timestamptz,
  p_status text,
  p_notes text,
  p_artist_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_song public.vote_songs;
begin
  if not public.has_house_permission('vote_statistics', 'create') then
    raise exception 'You are not authorized to create vote songs.';
  end if;
  if nullif(trim(p_title), '') is null then raise exception 'Song title is required.'; end if;
  if p_status not in ('planning', 'voting', 'completed', 'cancelled') then
    raise exception 'Invalid song status.';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_artist_ids, array[]::uuid[])) as selected(artist_id)
    where not exists (select 1 from public.artists a where a.id = selected.artist_id)
  ) then
    raise exception 'One or more selected Artists no longer exist.';
  end if;

  insert into public.vote_songs (
    month_id, title, original_title, cover_url, song_url, original_artist,
    vote_date, status, notes, created_by
  ) values (
    p_month_id, trim(p_title), nullif(trim(p_original_title), ''),
    nullif(trim(p_cover_url), ''), nullif(trim(p_song_url), ''),
    nullif(trim(p_original_artist), ''), p_vote_date, p_status,
    nullif(trim(p_notes), ''), (select auth.uid())
  )
  returning * into created_song;

  insert into public.vote_song_artists (song_id, artist_id, created_by)
  select created_song.id, selected.artist_id, (select auth.uid())
  from (
    select distinct artist_id
    from unnest(coalesce(p_artist_ids, array[]::uuid[])) as selected_ids(artist_id)
  ) as selected
  on conflict (song_id, artist_id) do nothing;

  return to_jsonb(created_song);
end;
$$;

create or replace function public.update_vote_song_with_artists(
  p_id uuid,
  p_month_id uuid,
  p_title text,
  p_original_title text,
  p_cover_url text,
  p_song_url text,
  p_original_artist text,
  p_vote_date timestamptz,
  p_status text,
  p_notes text,
  p_artist_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_song public.vote_songs;
begin
  if not public.has_house_permission('vote_statistics', 'edit') then
    raise exception 'You are not authorized to edit vote songs.';
  end if;
  if nullif(trim(p_title), '') is null then raise exception 'Song title is required.'; end if;
  if p_status not in ('planning', 'voting', 'completed', 'cancelled') then
    raise exception 'Invalid song status.';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_artist_ids, array[]::uuid[])) as selected(artist_id)
    where not exists (select 1 from public.artists a where a.id = selected.artist_id)
  ) then
    raise exception 'One or more selected Artists no longer exist.';
  end if;

  update public.vote_songs
  set month_id = p_month_id,
      title = trim(p_title),
      original_title = nullif(trim(p_original_title), ''),
      cover_url = nullif(trim(p_cover_url), ''),
      song_url = nullif(trim(p_song_url), ''),
      original_artist = nullif(trim(p_original_artist), ''),
      vote_date = p_vote_date,
      status = p_status,
      notes = nullif(trim(p_notes), ''),
      updated_at = now()
  where id = p_id
  returning * into updated_song;

  if updated_song.id is null then raise exception 'Vote song not found.'; end if;

  insert into public.vote_song_artists (song_id, artist_id, created_by)
  select updated_song.id, selected.artist_id, (select auth.uid())
  from (
    select distinct artist_id
    from unnest(coalesce(p_artist_ids, array[]::uuid[])) as selected_ids(artist_id)
  ) as selected
  on conflict (song_id, artist_id) do nothing;

  return to_jsonb(updated_song);
end;
$$;

drop policy if exists "House members can view artists" on public.artists;
create policy "House members can view artists"
  on public.artists for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
      or public.has_house_permission('vote_statistics', 'view')
    )
  );

create or replace function public.list_artists()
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
  select a.id, a.stage_name, a.status, p.username, p.id, p.stage_name,
    p.avatar_url, a.avatar_path, a.created_at
  from public.artists a
  left join public.profiles p on p.artist_id = a.id
  where (select auth.uid()) is not null
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
      or public.has_house_permission('vote_statistics', 'view')
    )
  order by a.stage_name, a.id;
$$;

revoke all on function public.list_artists() from public, anon;
grant execute on function public.list_artists() to authenticated;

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
      or public.has_house_permission('vote_statistics', 'view')
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.avatar_url = storage.objects.name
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
      or public.has_house_permission('vote_statistics', 'view')
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.avatar_url = storage.objects.name
      )
    )
  );

revoke all on function public.create_vote_song_with_artists(uuid,text,text,text,text,text,timestamptz,text,text,uuid[]) from public, anon;
revoke all on function public.update_vote_song_with_artists(uuid,uuid,text,text,text,text,text,timestamptz,text,text,uuid[]) from public, anon;
grant execute on function public.create_vote_song_with_artists(uuid,text,text,text,text,text,timestamptz,text,text,uuid[]) to authenticated;
grant execute on function public.update_vote_song_with_artists(uuid,uuid,text,text,text,text,text,timestamptz,text,text,uuid[]) to authenticated;

notify pgrst, 'reload schema';
