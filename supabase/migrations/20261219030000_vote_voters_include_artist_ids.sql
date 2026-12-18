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
            'id', p.id,
            'artist_id', a.id,
            'stage_name', p.stage_name,
            'username', p.username,
            'artist_stage_name', a.stage_name,
            'avatar_url', p.avatar_url,
            'voted_at', vr.voted_at
          ) order by vr.voted_at desc
        )
        from public.vote_records vr
        join public.profiles p on p.id = vr.voter_id
        left join public.artists a on a.id = p.artist_id
        where vr.song_id = s.id
      ), '[]'::jsonb)
    ) order by s.created_at desc, s.title
  ), '[]'::jsonb)
  from public.vote_songs s
  where (select auth.uid()) is not null
    and public.has_house_permission('vote_statistics', 'view');
$$;

revoke all on function public.list_vote_voters() from public, anon;
grant execute on function public.list_vote_voters() to authenticated;

notify pgrst, 'reload schema';
