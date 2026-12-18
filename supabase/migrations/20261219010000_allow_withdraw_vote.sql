create or replace function public.withdraw_vote(p_song_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_month public.vote_months;
  v_vote_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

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
    and voter_id = v_user_id
  returning id into v_vote_id;

  if v_vote_id is null then raise exception 'Your vote for this project was not found.'; end if;
end;
$$;

revoke all on function public.withdraw_vote(uuid) from public, anon;
grant execute on function public.withdraw_vote(uuid) to authenticated;

notify pgrst, 'reload schema';
