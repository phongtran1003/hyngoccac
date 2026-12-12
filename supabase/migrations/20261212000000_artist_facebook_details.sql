alter table public.artists
  add column if not exists facebook_name text,
  add column if not exists facebook_url text;

drop function if exists public.list_artists();

create function public.list_artists()
returns table (
  id uuid,
  stage_name text,
  facebook_name text,
  facebook_url text,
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
  select a.id, a.stage_name, a.facebook_name, a.facebook_url, a.status,
    p.username, p.id, p.stage_name, p.avatar_url, a.avatar_path, a.created_at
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
