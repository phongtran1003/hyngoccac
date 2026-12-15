create or replace function public.hard_delete_member(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_target public.profiles%rowtype;
  v_artist_avatar_path text;
  v_avatar_paths text[] := array[]::text[];
  v_recording_paths text[] := array[]::text[];
begin
  if not public.is_house_admin() then
    raise exception 'Only an active Admin can permanently delete a member.';
  end if;
  if p_member_id is null or p_member_id = v_actor_id then
    raise exception 'You cannot permanently delete your own account.';
  end if;

  perform pg_advisory_xact_lock(814223, 1);
  select p.*
  into v_target
  from public.profiles p
  where p.id = p_member_id
  for update;

  if not found then
    raise exception 'The member no longer exists.';
  end if;

  if v_target.role = 'admin'
    and public.account_access_is_enabled(v_target.id)
    and (
      select count(*)
      from public.profiles p
      where p.role = 'admin'
        and public.account_access_is_enabled(p.id)
    ) <= 1
  then
    raise exception 'The last active Admin cannot be permanently deleted.';
  end if;

  if v_target.artist_id is not null then
    select a.avatar_path
    into v_artist_avatar_path
    from public.artists a
    where a.id = v_target.artist_id;
  end if;

  select coalesce(array_agg(distinct path), array[]::text[])
  into v_avatar_paths
  from unnest(array[v_target.avatar_url, v_artist_avatar_path]) as paths(path)
  where path like 'artists/%';

  select coalesce(array_agg(o.name order by o.name), array[]::text[])
  into v_recording_paths
  from storage.objects o
  where o.bucket_id = 'recording-files'
    and o.name like p_member_id::text || '/%';

  delete from public.profile_admin_audit
  where actor_id = p_member_id or target_id = p_member_id;

  update public.projects set created_by = null where created_by = p_member_id;
  update public.artists set created_by = null where created_by = p_member_id;
  update public.vote_months set created_by = null where created_by = p_member_id;
  update public.vote_songs set created_by = null where created_by = p_member_id;
  update public.vote_song_artists set created_by = null where created_by = p_member_id;
  update public.recording_tasks set created_by = v_actor_id where created_by = p_member_id;
  update public.recording_assignments set assigned_by = v_actor_id where assigned_by = p_member_id;
  update public.voice_submissions set reviewed_by = null where reviewed_by = p_member_id;

  delete from public.voice_reviews where reviewer_id = p_member_id;
  delete from public.project_members
  where v_target.artist_id is not null
    and artist_id = v_target.artist_id;
  delete from public.activity_logs
  where actor_id = p_member_id
    or (entity_type = 'member' and entity_id = p_member_id)
    or (
      v_target.artist_id is not null
      and metadata ->> 'artist_id' = v_target.artist_id::text
    );
  delete from public.recording_assignments where artist_id = p_member_id;
  delete from public.vote_records where voter_id = p_member_id;
  delete from public.vote_song_artists
  where v_target.artist_id is not null
    and artist_id = v_target.artist_id;
  delete from public.artists
  where v_target.artist_id is not null
    and id = v_target.artist_id;

  delete from auth.users where id = p_member_id;
  if not found then
    raise exception 'The member authentication account could not be deleted.';
  end if;

  return jsonb_build_object(
    'avatar_paths', to_jsonb(v_avatar_paths),
    'recording_paths', to_jsonb(v_recording_paths)
  );
end;
$$;

revoke all on function public.hard_delete_member(uuid) from public, anon;
grant execute on function public.hard_delete_member(uuid) to authenticated;
