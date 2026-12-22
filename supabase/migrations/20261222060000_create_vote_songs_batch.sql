create or replace function public.create_vote_songs_batch(
  p_month_id uuid,
  p_songs jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_artist_ids uuid[];
  v_created_song jsonb;
  v_created_songs jsonb := '[]'::jsonb;
begin
  if not public.has_house_permission('vote_statistics', 'create') then
    raise exception 'You are not authorized to create vote songs.';
  end if;
  if jsonb_typeof(p_songs) is distinct from 'array' then
    raise exception 'Vote songs must be provided as an array.';
  end if;
  if jsonb_array_length(p_songs) not between 1 and 50 then
    raise exception 'Add between 1 and 50 vote songs at a time.';
  end if;

  for v_item in
    select item
    from jsonb_array_elements(p_songs) as songs(item)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Each vote song must be an object.';
    end if;
    if jsonb_typeof(coalesce(v_item -> 'artist_ids', '[]'::jsonb)) is distinct from 'array' then
      raise exception 'Artist IDs must be provided as an array.';
    end if;

    select coalesce(array_agg(artist_id::uuid), array[]::uuid[])
    into v_artist_ids
    from jsonb_array_elements_text(coalesce(v_item -> 'artist_ids', '[]'::jsonb)) as artists(artist_id);

    v_created_song := public.create_vote_song_with_artists(
      p_month_id,
      v_item ->> 'title',
      v_item ->> 'original_title',
      v_item ->> 'cover_url',
      v_item ->> 'song_url',
      v_item ->> 'original_artist',
      nullif(v_item ->> 'vote_date', '')::timestamptz,
      coalesce(v_item ->> 'status', 'voting'),
      v_item ->> 'notes',
      v_artist_ids
    );
    v_created_songs := v_created_songs || jsonb_build_array(v_created_song);
  end loop;

  return v_created_songs;
end;
$$;

revoke all on function public.create_vote_songs_batch(uuid, jsonb) from public, anon;
grant execute on function public.create_vote_songs_batch(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
