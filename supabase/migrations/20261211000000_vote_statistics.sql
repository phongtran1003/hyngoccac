alter table public.role_permissions
  drop constraint if exists role_permissions_page_action_check;

delete from public.role_permissions
where page_key = 'votes';

alter table public.role_permissions
  add constraint role_permissions_page_action_check check (
    (page_key = 'dashboard' and action_key = 'view')
    or (page_key = 'projects' and action_key in ('view', 'create', 'edit', 'delete'))
    or (page_key = 'members' and action_key in ('view', 'edit', 'deactivate', 'assign_role'))
    or (page_key = 'settings' and action_key in ('view', 'edit'))
    or (page_key = 'vote_statistics' and action_key in ('view', 'create', 'edit', 'delete'))
  );

insert into public.role_permissions (role_id, page_key, action_key)
select r.id, 'vote_statistics', action_key
from public.roles r
cross join (values ('view'), ('create'), ('edit'), ('delete')) as actions(action_key)
where r.id in ('admin', 'qtv')
on conflict do nothing;

insert into public.role_permissions (role_id, page_key, action_key)
values ('member', 'vote_statistics', 'view')
on conflict do nothing;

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

create table if not exists public.vote_months (
  id uuid primary key default gen_random_uuid(),
  month integer not null check (month between 1 and 12),
  year integer not null check (year between 2000 and 2100),
  description text,
  status text not null default 'planning' check (status in ('planning', 'open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (month, year)
);

create table if not exists public.vote_songs (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.vote_months(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  original_title text,
  cover_url text,
  song_url text,
  original_artist text,
  vote_date timestamptz,
  status text not null default 'planning'
    check (status in ('planning', 'voting', 'completed', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists public.vote_song_artists (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.vote_songs(id) on delete cascade,
  artist_id uuid not null references public.artists(id) on delete restrict,
  participation_role text,
  participation_status text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (song_id, artist_id)
);

create table if not exists public.vote_records (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.vote_songs(id) on delete cascade,
  voter_id uuid not null references public.profiles(id) on delete cascade,
  voted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (song_id, voter_id)
);

create index if not exists vote_songs_month_created_idx on public.vote_songs(month_id, created_at desc);
create index if not exists vote_songs_status_idx on public.vote_songs(status);
create index if not exists vote_song_artists_song_idx on public.vote_song_artists(song_id);
create index if not exists vote_song_artists_artist_idx on public.vote_song_artists(artist_id);
create index if not exists vote_records_song_idx on public.vote_records(song_id);

alter table public.vote_months enable row level security;
alter table public.vote_songs enable row level security;
alter table public.vote_song_artists enable row level security;
alter table public.vote_records enable row level security;

drop policy if exists "Vote viewers can read months" on public.vote_months;
create policy "Vote viewers can read months"
  on public.vote_months for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('vote_statistics', 'view'));

drop policy if exists "Vote managers can manage months" on public.vote_months;
drop policy if exists "Vote creators can create months" on public.vote_months;
create policy "Vote creators can create months"
  on public.vote_months for insert to authenticated
  with check (public.has_house_permission('vote_statistics', 'create'));
drop policy if exists "Vote editors can update months" on public.vote_months;
create policy "Vote editors can update months"
  on public.vote_months for update to authenticated
  using (public.has_house_permission('vote_statistics', 'edit'))
  with check (public.has_house_permission('vote_statistics', 'edit'));
drop policy if exists "Vote deleters can delete months" on public.vote_months;
create policy "Vote deleters can delete months"
  on public.vote_months for delete to authenticated
  using (public.has_house_permission('vote_statistics', 'delete'));

drop policy if exists "Vote viewers can read songs" on public.vote_songs;
create policy "Vote viewers can read songs"
  on public.vote_songs for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('vote_statistics', 'view'));

drop policy if exists "Vote managers can manage songs" on public.vote_songs;
drop policy if exists "Vote creators can create songs" on public.vote_songs;
create policy "Vote creators can create songs"
  on public.vote_songs for insert to authenticated
  with check (public.has_house_permission('vote_statistics', 'create'));
drop policy if exists "Vote editors can update songs" on public.vote_songs;
create policy "Vote editors can update songs"
  on public.vote_songs for update to authenticated
  using (public.has_house_permission('vote_statistics', 'edit'))
  with check (public.has_house_permission('vote_statistics', 'edit'));
drop policy if exists "Vote deleters can delete songs" on public.vote_songs;
create policy "Vote deleters can delete songs"
  on public.vote_songs for delete to authenticated
  using (public.has_house_permission('vote_statistics', 'delete'));

drop policy if exists "Vote viewers can read song artists" on public.vote_song_artists;
create policy "Vote viewers can read song artists"
  on public.vote_song_artists for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('vote_statistics', 'view'));

drop policy if exists "Vote managers can manage song artists" on public.vote_song_artists;
drop policy if exists "Vote creators can add song artists" on public.vote_song_artists;
create policy "Vote creators can add song artists"
  on public.vote_song_artists for insert to authenticated
  with check (public.has_house_permission('vote_statistics', 'create'));
drop policy if exists "Vote editors can update song artists" on public.vote_song_artists;
create policy "Vote editors can update song artists"
  on public.vote_song_artists for update to authenticated
  using (public.has_house_permission('vote_statistics', 'edit'))
  with check (public.has_house_permission('vote_statistics', 'edit'));
drop policy if exists "Vote deleters can remove song artists" on public.vote_song_artists;
create policy "Vote deleters can remove song artists"
  on public.vote_song_artists for delete to authenticated
  using (public.has_house_permission('vote_statistics', 'delete'));

drop policy if exists "Vote viewers can read vote records" on public.vote_records;
create policy "Vote viewers can read vote records"
  on public.vote_records for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('vote_statistics', 'view'));

grant select on public.vote_months, public.vote_songs, public.vote_song_artists, public.vote_records to authenticated;
grant insert, update, delete on public.vote_months, public.vote_songs, public.vote_song_artists to authenticated;
grant select, insert, update, delete on public.vote_records to authenticated;

create or replace function public.vote_manager() returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_house_permission('vote_statistics', 'create')
    or public.has_house_permission('vote_statistics', 'edit')
    or public.has_house_permission('vote_statistics', 'delete');
$$;

create or replace function public.list_vote_statistics()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'month', m.month,
      'year', m.year,
      'month_id', m.id,
      'description', m.description,
      'status', m.status,
      'songs', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'month_id', s.month_id,
            'title', s.title,
            'original_title', s.original_title,
            'cover_url', s.cover_url,
            'song_url', s.song_url,
            'original_artist', s.original_artist,
            'vote_date', s.vote_date,
            'status', s.status,
            'notes', s.notes,
            'created_at', s.created_at,
            'updated_at', s.updated_at,
            'vote_count', (select count(*) from public.vote_records vr where vr.song_id = s.id),
            'artists', coalesce((
              select jsonb_agg(
                jsonb_build_object(
                  'participation_id', vsa.id,
                  'id', a.id,
                  'stage_name', a.stage_name,
                  'status', a.status,
                  'username', pr.username,
                  'account_id', pr.id,
                  'account_stage_name', pr.stage_name,
                  'account_avatar_url', pr.avatar_url,
                  'avatar_path', a.avatar_path,
                  'participation_role', vsa.participation_role,
                  'participation_status', vsa.participation_status,
                  'created_at', vsa.created_at
                ) order by a.stage_name, a.id
              )
              from public.vote_song_artists vsa
              join public.artists a on a.id = vsa.artist_id
              left join public.profiles pr on pr.artist_id = a.id
              where vsa.song_id = s.id
            ), '[]'::jsonb)
          ) order by s.created_at desc, s.title
        )
        from public.vote_songs s
        where s.month_id = m.id
      ), '[]'::jsonb)
    ) order by m.year desc, m.month desc
  ), '[]'::jsonb)
  from public.vote_months m
  where (select auth.uid()) is not null
    and public.has_house_permission('vote_statistics', 'view');
$$;

create or replace function public.create_vote_month(p_month integer, p_year integer, p_description text, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.vote_months;
begin
  if not public.has_house_permission('vote_statistics', 'create') then raise exception 'You are not authorized to create vote months.'; end if;
  if p_month not between 1 and 12 then raise exception 'Month must be between 1 and 12.'; end if;
  if p_year not between 2000 and 2100 then raise exception 'Invalid year.'; end if;
  if p_status not in ('planning','open','closed') then raise exception 'Invalid month status.'; end if;
  insert into public.vote_months(month, year, description, status, created_by)
  values (p_month, p_year, nullif(trim(p_description), ''), p_status, (select auth.uid()))
  returning * into r;
  return to_jsonb(r);
end;
$$;

create or replace function public.update_vote_month(p_id uuid, p_month integer, p_year integer, p_description text, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.vote_months;
begin
  if not public.has_house_permission('vote_statistics', 'edit') then raise exception 'You are not authorized to edit vote months.'; end if;
  if p_month not between 1 and 12 or p_year not between 2000 and 2100 then raise exception 'Invalid month or year.'; end if;
  if p_status not in ('planning','open','closed') then raise exception 'Invalid month status.'; end if;
  update public.vote_months set month=p_month, year=p_year, description=nullif(trim(p_description),''),
    status=p_status, updated_at=now() where id=p_id returning * into r;
  if r.id is null then raise exception 'Vote month not found.'; end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.delete_vote_month(p_id uuid, p_confirm_delete_songs boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare song_count integer;
begin
  if not public.has_house_permission('vote_statistics', 'delete') then raise exception 'You are not authorized to delete vote months.'; end if;
  select count(*) into song_count from public.vote_songs where month_id=p_id;
  if song_count > 0 and not p_confirm_delete_songs then
    raise exception 'This month contains % song(s). Confirm deletion to remove all of them.', song_count;
  end if;
  delete from public.vote_months where id=p_id;
end;
$$;

create or replace function public.create_vote_song(p_month_id uuid, p_title text, p_original_title text,
  p_cover_url text, p_song_url text, p_original_artist text, p_vote_date timestamptz, p_status text, p_notes text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.vote_songs;
begin
  if not public.has_house_permission('vote_statistics', 'create') then raise exception 'You are not authorized to create vote songs.'; end if;
  if nullif(trim(p_title),'') is null then raise exception 'Song title is required.'; end if;
  if p_status not in ('planning','voting','completed','cancelled') then raise exception 'Invalid song status.'; end if;
  insert into public.vote_songs(month_id,title,original_title,cover_url,song_url,original_artist,vote_date,status,notes,created_by)
  values (p_month_id,trim(p_title),nullif(trim(p_original_title),''),nullif(trim(p_cover_url),''),
    nullif(trim(p_song_url),''),nullif(trim(p_original_artist),''),p_vote_date,p_status,nullif(trim(p_notes),''),(select auth.uid()))
  returning * into r;
  return to_jsonb(r);
end;
$$;

create or replace function public.update_vote_song(p_id uuid, p_month_id uuid, p_title text, p_original_title text,
  p_cover_url text, p_song_url text, p_original_artist text, p_vote_date timestamptz, p_status text, p_notes text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.vote_songs;
begin
  if not public.has_house_permission('vote_statistics', 'edit') then raise exception 'You are not authorized to edit vote songs.'; end if;
  if nullif(trim(p_title),'') is null then raise exception 'Song title is required.'; end if;
  if p_status not in ('planning','voting','completed','cancelled') then raise exception 'Invalid song status.'; end if;
  update public.vote_songs set month_id=p_month_id,title=trim(p_title),original_title=nullif(trim(p_original_title),''),
    cover_url=nullif(trim(p_cover_url),''),song_url=nullif(trim(p_song_url),''),
    original_artist=nullif(trim(p_original_artist),''),vote_date=p_vote_date,status=p_status,
    notes=nullif(trim(p_notes),''),updated_at=now() where id=p_id returning * into r;
  if r.id is null then raise exception 'Vote song not found.'; end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.delete_vote_song(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_house_permission('vote_statistics', 'delete') then raise exception 'You are not authorized to delete vote songs.'; end if;
  delete from public.vote_songs where id=p_id;
end;
$$;

create or replace function public.add_vote_song_artists(p_song_id uuid, p_artist_ids uuid[], p_role text default null, p_status text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare added_count integer;
begin
  if not public.has_house_permission('vote_statistics', 'create') then raise exception 'You are not authorized to add artist participation.'; end if;
  if p_artist_ids is null or cardinality(p_artist_ids)=0 then raise exception 'Select at least one artist.'; end if;
  insert into public.vote_song_artists(song_id, artist_id, participation_role, participation_status, created_by)
  select p_song_id, distinct_id, nullif(trim(p_role),''), nullif(trim(p_status),''), (select auth.uid())
  from (select distinct id as distinct_id from unnest(p_artist_ids) id) ids
  where exists (select 1 from public.artists a where a.id=ids.distinct_id)
  on conflict (song_id, artist_id) do nothing;
  get diagnostics added_count=row_count;
  return added_count;
end;
$$;

create or replace function public.update_vote_song_artist(p_id uuid, p_role text, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.vote_song_artists;
begin
  if not public.has_house_permission('vote_statistics', 'edit') then raise exception 'You are not authorized to edit artist participation.'; end if;
  update public.vote_song_artists set participation_role=nullif(trim(p_role),''),
    participation_status=nullif(trim(p_status),'') where id=p_id returning * into r;
  if r.id is null then raise exception 'Artist participation not found.'; end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.remove_vote_song_artist(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_house_permission('vote_statistics', 'delete') then raise exception 'You are not authorized to remove artist participation.'; end if;
  delete from public.vote_song_artists where id=p_id;
end;
$$;

revoke all on function public.list_vote_statistics() from public, anon;
revoke all on function public.create_vote_month(integer,integer,text,text) from public, anon;
revoke all on function public.update_vote_month(uuid,integer,integer,text,text) from public, anon;
revoke all on function public.delete_vote_month(uuid,boolean) from public, anon;
revoke all on function public.create_vote_song(uuid,text,text,text,text,text,timestamptz,text,text) from public, anon;
revoke all on function public.update_vote_song(uuid,uuid,text,text,text,text,text,timestamptz,text,text) from public, anon;
revoke all on function public.delete_vote_song(uuid) from public, anon;
revoke all on function public.add_vote_song_artists(uuid,uuid[],text,text) from public, anon;
revoke all on function public.update_vote_song_artist(uuid,text,text) from public, anon;
revoke all on function public.remove_vote_song_artist(uuid) from public, anon;

grant execute on function public.list_vote_statistics() to authenticated;
grant execute on function public.create_vote_month(integer,integer,text,text) to authenticated;
grant execute on function public.update_vote_month(uuid,integer,integer,text,text) to authenticated;
grant execute on function public.delete_vote_month(uuid,boolean) to authenticated;
grant execute on function public.create_vote_song(uuid,text,text,text,text,text,timestamptz,text,text) to authenticated;
grant execute on function public.update_vote_song(uuid,uuid,text,text,text,text,text,timestamptz,text,text) to authenticated;
grant execute on function public.delete_vote_song(uuid) to authenticated;
grant execute on function public.add_vote_song_artists(uuid,uuid[],text,text) to authenticated;
grant execute on function public.update_vote_song_artist(uuid,text,text) to authenticated;
grant execute on function public.remove_vote_song_artist(uuid) to authenticated;

notify pgrst, 'reload schema';
