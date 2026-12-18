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

revoke all on function public.submit_vote(uuid) from public, anon;
grant execute on function public.submit_vote(uuid) to authenticated;

notify pgrst, 'reload schema';
