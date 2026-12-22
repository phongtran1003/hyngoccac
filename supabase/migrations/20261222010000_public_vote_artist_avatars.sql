create or replace function public.list_public_vote_artists(p_song_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if not exists (select 1 from public.vote_songs s where s.id = p_song_id) then
    raise exception 'Vote project not found.';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'stage_name', a.stage_name,
        'avatar_path', a.avatar_path
      )
      order by a.stage_name, a.id
    )
    from (
      select distinct coalesce(vr.artist_id, p.artist_id) as artist_id
      from public.vote_records vr
      left join public.profiles p on p.id = vr.voter_id
      where vr.song_id = p_song_id
    ) voters
    join public.artists a on a.id = voters.artist_id
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_public_vote_artists(uuid) from public, anon;
grant execute on function public.list_public_vote_artists(uuid) to authenticated;

notify pgrst, 'reload schema';
