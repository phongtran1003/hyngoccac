alter table public.vote_months
  add column if not exists start_at timestamptz,
  add column if not exists end_at timestamptz,
  add column if not exists show_public_results boolean not null default true;

alter table public.vote_months
  drop constraint if exists vote_months_valid_period;

alter table public.vote_months
  add constraint vote_months_valid_period
  check (start_at is null or end_at is null or end_at >= start_at);

create index if not exists vote_records_voter_idx on public.vote_records(voter_id, voted_at desc);
create index if not exists vote_months_status_idx on public.vote_months(status, year desc, month desc);

drop policy if exists "Vote viewers can read vote records" on public.vote_records;
drop policy if exists "Users can read their own vote records" on public.vote_records;
drop policy if exists "Vote managers can read vote records" on public.vote_records;
create policy "Users can read their own vote records"
  on public.vote_records for select to authenticated
  using ((select auth.uid()) = voter_id);

drop policy if exists "Vote managers can read vote records" on public.vote_records;
create policy "Vote managers can read vote records"
  on public.vote_records for select to authenticated
  using (public.has_house_permission('vote_statistics', 'view'));

revoke insert, update, delete on public.vote_records from authenticated, anon;
grant select on public.vote_records to authenticated;

create or replace function public.create_vote_month(
  p_month integer,
  p_year integer,
  p_description text,
  p_status text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_show_public_results boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.vote_months;
begin
  if not public.has_house_permission('vote_statistics', 'create') then
    raise exception 'You are not authorized to create vote months.';
  end if;
  if p_month not between 1 and 12 then raise exception 'Month must be between 1 and 12.'; end if;
  if p_year not between 2000 and 2100 then raise exception 'Invalid year.'; end if;
  if p_status not in ('planning', 'open', 'closed') then raise exception 'Invalid month status.'; end if;
  if p_start_at is not null and p_end_at is not null and p_end_at < p_start_at then
    raise exception 'Voting end time must be after the start time.';
  end if;

  insert into public.vote_months (
    month, year, description, status, start_at, end_at, show_public_results, created_by
  ) values (
    p_month, p_year, nullif(trim(p_description), ''), p_status,
    p_start_at, p_end_at, coalesce(p_show_public_results, true), (select auth.uid())
  )
  returning * into r;
  return to_jsonb(r);
end;
$$;

create or replace function public.update_vote_month(
  p_id uuid,
  p_month integer,
  p_year integer,
  p_description text,
  p_status text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_show_public_results boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.vote_months;
begin
  if not public.has_house_permission('vote_statistics', 'edit') then
    raise exception 'You are not authorized to edit vote months.';
  end if;
  if p_month not between 1 and 12 or p_year not between 2000 and 2100 then
    raise exception 'Invalid month or year.';
  end if;
  if p_status not in ('planning', 'open', 'closed') then raise exception 'Invalid month status.'; end if;
  if p_start_at is not null and p_end_at is not null and p_end_at < p_start_at then
    raise exception 'Voting end time must be after the start time.';
  end if;

  update public.vote_months
  set month = p_month,
      year = p_year,
      description = nullif(trim(p_description), ''),
      status = p_status,
      start_at = p_start_at,
      end_at = p_end_at,
      show_public_results = coalesce(p_show_public_results, true),
      updated_at = now()
  where id = p_id
  returning * into r;

  if r.id is null then raise exception 'Vote month not found.'; end if;
  return to_jsonb(r);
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
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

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
              where vr.song_id = s.id and vr.voter_id = v_user_id
            )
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

  insert into public.vote_records (song_id, voter_id, voted_at)
  values (p_song_id, v_user_id, now())
  on conflict (song_id, voter_id) do nothing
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
  where vr.voter_id = (select auth.uid());
$$;

revoke all on function public.create_vote_month(integer,integer,text,text,timestamptz,timestamptz,boolean) from public, anon;
revoke all on function public.update_vote_month(uuid,integer,integer,text,text,timestamptz,timestamptz,boolean) from public, anon;
revoke all on function public.list_public_votes(text) from public, anon;
revoke all on function public.submit_vote(uuid) from public, anon;
revoke all on function public.list_my_vote_history() from public, anon;
grant execute on function public.create_vote_month(integer,integer,text,text,timestamptz,timestamptz,boolean) to authenticated;
grant execute on function public.update_vote_month(uuid,integer,integer,text,text,timestamptz,timestamptz,boolean) to authenticated;
grant execute on function public.list_public_votes(text) to authenticated;
grant execute on function public.submit_vote(uuid) to authenticated;
grant execute on function public.list_my_vote_history() to authenticated;

create or replace function public.list_vote_statistics()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'month', m.month,
      'year', m.year,
      'month_id', m.id,
      'description', m.description,
      'status', m.status,
      'start_at', m.start_at,
      'end_at', m.end_at,
      'show_public_results', m.show_public_results,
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

revoke all on function public.list_vote_statistics() from public, anon;
grant execute on function public.list_vote_statistics() to authenticated;

notify pgrst, 'reload schema';
