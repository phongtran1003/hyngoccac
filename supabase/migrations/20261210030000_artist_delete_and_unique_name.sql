alter table public.profiles
  drop constraint if exists profiles_artist_id_fkey;
alter table public.profiles
  add constraint profiles_artist_id_fkey
  foreign key (artist_id) references public.artists(id) on delete restrict;

do $$
begin
  if not exists (
    select 1
    from public.artists
    group by lower(btrim(stage_name))
    having count(*) > 1
  ) then
    create unique index if not exists artists_stage_name_unique_idx
      on public.artists (lower(btrim(stage_name)));
  else
    raise notice 'Existing duplicate artist names will remain until renamed. New duplicates are blocked by the artist-name trigger.';
  end if;
end;
$$;

create or replace function public.enforce_unique_artist_stage_name()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_normalized_name text;
begin
  if tg_op = 'UPDATE' and new.stage_name is not distinct from old.stage_name then
    return new;
  end if;

  v_normalized_name := lower(btrim(new.stage_name));
  perform pg_advisory_xact_lock(hashtextextended(v_normalized_name, 0));

  if exists (
    select 1
    from public.artists a
    where lower(btrim(a.stage_name)) = v_normalized_name
      and (tg_op = 'INSERT' or a.id <> new.id)
  ) then
    raise exception using
      errcode = '23505',
      message = 'An artist with this stage name already exists.',
      constraint = 'artists_stage_name_unique_idx';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_unique_artist_stage_name() from public, anon, authenticated;
drop trigger if exists enforce_unique_artist_stage_name on public.artists;
create trigger enforce_unique_artist_stage_name
  before insert or update of stage_name on public.artists
  for each row execute function public.enforce_unique_artist_stage_name();

create or replace function public.delete_artist(p_artist_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_house_permission('members', 'deactivate') then
    raise exception 'You are not authorized to delete artists.';
  end if;
  if not exists (select 1 from public.artists where id = p_artist_id) then
    raise exception 'This artist no longer exists.';
  end if;
  if exists (select 1 from public.profiles where artist_id = p_artist_id)
    or exists (select 1 from public.project_members where artist_id = p_artist_id) then
    raise exception 'This artist is linked to an account or a project. Deactivate the artist to preserve its history.';
  end if;

  delete from public.artists where id = p_artist_id;
end;
$$;

revoke all on function public.delete_artist(uuid) from public, anon;
grant execute on function public.delete_artist(uuid) to authenticated;

notify pgrst, 'reload schema';
