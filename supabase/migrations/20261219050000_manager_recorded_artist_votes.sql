alter table public.vote_records
  alter column voter_id drop not null,
  add column if not exists artist_id uuid references public.artists(id) on delete cascade,
  add column if not exists vote_source text not null default 'account',
  add column if not exists recorded_by uuid references auth.users(id) on delete set null;

update public.vote_records vr
set artist_id = p.artist_id,
    recorded_by = coalesce(vr.recorded_by, vr.voter_id)
from public.profiles p
where p.id = vr.voter_id
  and (vr.artist_id is null or vr.recorded_by is null);

alter table public.vote_records
  drop constraint if exists vote_records_vote_source_check,
  add constraint vote_records_vote_source_check
    check (vote_source in ('account', 'manager')),
  drop constraint if exists vote_records_identity_check,
  add constraint vote_records_identity_check
    check (
      (vote_source = 'account' and voter_id is not null)
      or (vote_source = 'manager' and artist_id is not null)
    );

create unique index if not exists vote_records_song_artist_idx
  on public.vote_records(song_id, artist_id)
  where artist_id is not null;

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

  insert into public.vote_records (
    song_id, artist_id, voted_at, vote_source, recorded_by
  )
  select created_song.id, selected.artist_id, now(), 'manager', (select auth.uid())
  from (
    select distinct artist_id
    from unnest(coalesce(p_artist_ids, array[]::uuid[])) as selected_ids(artist_id)
  ) as selected
  on conflict do nothing;

  return to_jsonb(created_song);
end;
$$;

create or replace function public.submit_vote(p_song_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_profile public.profiles;
  v_song public.vote_songs;
  v_month public.vote_months;
  v_record public.vote_records;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  select * into v_profile from public.profiles where id = v_user_id;
  if v_profile.id is null then raise exception 'Profile not found.'; end if;
  if v_profile.status <> 'active' or v_profile.approval_status <> 'approved' then
    raise exception 'An active, approved account is required to vote.';
  end if;
  if v_profile.artist_id is null then
    raise exception 'Your account is not linked to an artist and cannot vote.';
  end if;

  select * into v_song from public.vote_songs where id = p_song_id;
  if v_song.id is null then raise exception 'Vote project not found.'; end if;
  if v_song.status <> 'voting' then raise exception 'This project is not open for voting.'; end if;

  select * into v_month from public.vote_months where id = v_song.month_id;
  if v_month.status = 'open' and v_month.end_at is not null and v_month.end_at <= now() then
    update public.vote_months set status = 'closed', updated_at = now() where id = v_month.id;
    v_month.status := 'closed';
  end if;

  if v_month.status <> 'open' then raise exception 'This voting month is closed.'; end if;
  if v_month.start_at is not null and now() < v_month.start_at then raise exception 'Voting has not started yet.'; end if;
  if v_month.end_at is not null and now() >= v_month.end_at then raise exception 'The voting period has ended.'; end if;

  insert into public.vote_records (
    song_id, voter_id, artist_id, voted_at, vote_source, recorded_by
  )
  values (p_song_id, v_user_id, v_profile.artist_id, now(), 'account', v_user_id)
  on conflict do nothing
  returning * into v_record;

  if v_record.id is null then raise exception 'You have already voted for this project.'; end if;

  return jsonb_build_object(
    'id', v_record.id,
    'song_id', v_record.song_id,
    'voted_at', v_record.voted_at,
    'vote_count', (select count(*) from public.vote_records where song_id = p_song_id)
  );
end;
$$;

create or replace function public.withdraw_vote(p_song_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_artist_id uuid;
  v_month public.vote_months;
  v_deleted_count integer;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  select p.artist_id into v_artist_id
  from public.profiles p
  where p.id = v_user_id;

  select m.* into v_month
  from public.vote_months m
  join public.vote_songs s on s.month_id = m.id
  where s.id = p_song_id;
  if v_month.id is null then raise exception 'Vote project not found.'; end if;

  if v_month.status = 'open' and v_month.end_at is not null and v_month.end_at <= now() then
    update public.vote_months
    set status = 'closed', updated_at = now()
    where id = v_month.id;
    v_month.status := 'closed';
  end if;

  if v_month.status <> 'open' then
    raise exception 'A vote can only be withdrawn while the voting month is open.';
  end if;
  if v_month.start_at is not null and now() < v_month.start_at then
    raise exception 'Voting has not started yet.';
  end if;
  if v_month.end_at is not null and now() >= v_month.end_at then
    raise exception 'The voting period has ended.';
  end if;

  delete from public.vote_records
  where song_id = p_song_id
    and (
      voter_id = v_user_id
      or (
        vote_source = 'manager'
        and v_artist_id is not null
        and artist_id = v_artist_id
      )
    );
  get diagnostics v_deleted_count = row_count;

  if v_deleted_count = 0 then raise exception 'Your vote for this project was not found.'; end if;
end;
$$;

create or replace function public.list_public_votes(p_month_key text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_artist_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  select p.artist_id into v_artist_id
  from public.profiles p
  where p.id = v_user_id;

  update public.vote_months m
  set status = 'closed', updated_at = now()
  where m.status = 'open'
    and m.end_at is not null
    and m.end_at <= now();

  return coalesce(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'month', m.month,
      'year', m.year,
      'month_key', m.year::text || '-' || lpad(m.month::text, 2, '0'),
      'description', m.description,
      'status', m.status,
      'start_at', m.start_at,
      'end_at', m.end_at,
      'show_public_results', m.show_public_results,
      'songs', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'title', s.title,
            'original_title', s.original_title,
            'cover_url', s.cover_url,
            'song_url', s.song_url,
            'original_artist', s.original_artist,
            'status', s.status,
            'notes', s.notes,
            'vote_count', (select count(*) from public.vote_records vr where vr.song_id = s.id),
            'current_user_voted', exists (
              select 1 from public.vote_records vr
              where vr.song_id = s.id
                and (vr.voter_id = v_user_id or (v_artist_id is not null and vr.artist_id = v_artist_id))
            ),
            'current_user_vote_source', (
              select vr.vote_source
              from public.vote_records vr
              where vr.song_id = s.id
                and (vr.voter_id = v_user_id or (v_artist_id is not null and vr.artist_id = v_artist_id))
              order by case when vr.voter_id = v_user_id then 0 else 1 end
              limit 1
            ),
            'participating_artists', coalesce((
              select jsonb_agg(
                jsonb_build_object('id', a.id, 'stage_name', a.stage_name)
                order by a.stage_name, a.id
              )
              from public.vote_song_artists vsa
              join public.artists a on a.id = vsa.artist_id
              where vsa.song_id = s.id
            ), '[]'::jsonb)
          ) order by s.created_at, s.title
        )
        from public.vote_songs s
        where s.month_id = m.id
      ), '[]'::jsonb)
    ) order by
      case when m.status = 'open' then 0
           when m.status = 'planning' then 1
           else 2 end,
      m.year desc, m.month desc
  ), '[]'::jsonb)
  from public.vote_months m
  where p_month_key is null
     or m.id::text = p_month_key
     or (m.year::text || '-' || lpad(m.month::text, 2, '0')) = p_month_key;
end;
$$;

create or replace function public.list_my_vote_history()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'record_id', vr.id,
      'voted_at', vr.voted_at,
      'vote_source', vr.vote_source,
      'song_id', s.id,
      'song_title', s.title,
      'song_status', s.status,
      'month_id', m.id,
      'month', m.month,
      'year', m.year,
      'month_status', m.status
    ) order by vr.voted_at desc
  ), '[]'::jsonb)
  from public.vote_records vr
  join public.vote_songs s on s.id = vr.song_id
  join public.vote_months m on m.id = s.month_id
  where vr.voter_id = (select auth.uid())
     or vr.artist_id = (
       select p.artist_id
       from public.profiles p
       where p.id = (select auth.uid())
     );
$$;

create or replace function public.list_vote_voters()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'song_id', s.id,
      'voters', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', vr.id,
            'artist_id', coalesce(vr.artist_id, p.artist_id),
            'stage_name', coalesce(p.stage_name, ''),
            'username', p.username,
            'artist_stage_name', a.stage_name,
            'avatar_url', coalesce(p.avatar_url, a.avatar_path),
            'vote_source', vr.vote_source,
            'voted_at', vr.voted_at
          ) order by vr.voted_at desc, a.stage_name
        )
        from public.vote_records vr
        left join public.profiles p on p.id = vr.voter_id
        left join public.artists a on a.id = coalesce(vr.artist_id, p.artist_id)
        where vr.song_id = s.id
      ), '[]'::jsonb)
    ) order by s.created_at desc, s.title
  ), '[]'::jsonb)
  from public.vote_songs s
  where (select auth.uid()) is not null
    and public.has_house_permission('vote_statistics', 'view');
$$;

revoke all on function public.submit_vote(uuid) from public, anon;
revoke all on function public.withdraw_vote(uuid) from public, anon;
revoke all on function public.list_public_votes(text) from public, anon;
revoke all on function public.list_my_vote_history() from public, anon;
revoke all on function public.list_vote_voters() from public, anon;
grant execute on function public.submit_vote(uuid) to authenticated;
grant execute on function public.withdraw_vote(uuid) to authenticated;
grant execute on function public.list_public_votes(text) to authenticated;
grant execute on function public.list_my_vote_history() to authenticated;
grant execute on function public.list_vote_voters() to authenticated;

notify pgrst, 'reload schema';
