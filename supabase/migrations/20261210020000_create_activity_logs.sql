create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name_snapshot text not null,
  actor_avatar_url_snapshot text,
  action text not null check (action in (
    'project_created',
    'project_updated',
    'project_progress_updated',
    'project_completed',
    'project_deadline_changed',
    'project_member_added',
    'project_member_removed',
    'member_joined',
    'member_profile_updated',
    'member_role_changed',
    'member_status_changed',
    'vote_created',
    'vote_cast',
    'vote_closed',
    'vote_reopened'
  )),
  entity_type text not null check (entity_type in ('project', 'member', 'vote')),
  entity_id uuid not null,
  description text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_created_at_idx
  on public.activity_logs(created_at desc, id desc);
create index if not exists activity_logs_actor_id_idx
  on public.activity_logs(actor_id);
create index if not exists activity_logs_entity_idx
  on public.activity_logs(entity_type, entity_id);

alter table public.activity_logs enable row level security;
drop policy if exists "House members can view activity logs" on public.activity_logs;
create policy "House members can view activity logs"
  on public.activity_logs for select to authenticated
  using (
    (select auth.uid()) is not null
    and public.has_house_permission('dashboard', 'view')
  );
revoke all on public.activity_logs from public, anon, authenticated;
grant select on public.activity_logs to authenticated;

create or replace function public.record_activity(
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_entity_name text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := p_actor_id;
  v_actor_name text;
  v_actor_avatar text;
begin
  if v_actor_id is not null then
    select p.stage_name, p.avatar_url
    into v_actor_name, v_actor_avatar
    from public.profiles p
    where p.id = v_actor_id;

    if not found then
      v_actor_id := null;
    end if;
  end if;

  insert into public.activity_logs (
    actor_id,
    actor_name_snapshot,
    actor_avatar_url_snapshot,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_actor_id,
    coalesce(v_actor_name, 'System'),
    v_actor_avatar,
    p_action,
    p_entity_type,
    p_entity_id,
    jsonb_build_object('entity_name', p_entity_name) || coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.record_activity(uuid, text, text, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.log_project_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_changed_fields text[];
begin
  if tg_op = 'INSERT' then
    v_actor_id := coalesce(auth.uid(), new.created_by);
    perform public.record_activity(
      v_actor_id,
      'project_created',
      'project',
      new.id,
      new.song_name,
      jsonb_build_object(
        'progress', new.progress,
        'completed', new.completed,
        'deadline', new.deadline
      )
    );
    return new;
  end if;

  v_actor_id := auth.uid();

  if old.song_name is distinct from new.song_name
    or old.start_date is distinct from new.start_date then
    v_changed_fields := array[]::text[];
    if old.song_name is distinct from new.song_name then
      v_changed_fields := array_append(v_changed_fields, 'song_name');
    end if;
    if old.start_date is distinct from new.start_date then
      v_changed_fields := array_append(v_changed_fields, 'start_date');
    end if;
    perform public.record_activity(
      auth.uid(),
      'project_updated',
      'project',
      new.id,
      new.song_name,
      jsonb_build_object(
        'old_entity_name', old.song_name,
        'changed_fields', to_jsonb(v_changed_fields),
        'old_start_date', old.start_date,
        'new_start_date', new.start_date
      )
    );
  end if;

  if old.progress is distinct from new.progress then
    perform public.record_activity(
      auth.uid(),
      'project_progress_updated',
      'project',
      new.id,
      new.song_name,
      jsonb_build_object('old_progress', old.progress, 'new_progress', new.progress)
    );
  end if;

  if old.deadline is distinct from new.deadline then
    perform public.record_activity(
      auth.uid(),
      'project_deadline_changed',
      'project',
      new.id,
      new.song_name,
      jsonb_build_object('old_deadline', old.deadline, 'new_deadline', new.deadline)
    );
  end if;

  if old.completed is distinct from new.completed then
    if new.completed then
      perform public.record_activity(
        auth.uid(),
        'project_completed',
        'project',
        new.id,
        new.song_name,
        jsonb_build_object('progress', new.progress)
      );
    else
      perform public.record_activity(
        auth.uid(),
        'project_updated',
        'project',
        new.id,
        new.song_name,
        jsonb_build_object('old_completed', old.completed, 'new_completed', new.completed)
      );
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.log_project_activity() from public, anon, authenticated;
drop trigger if exists projects_activity_log on public.projects;
create trigger projects_activity_log
  after insert or update on public.projects
  for each row execute function public.log_project_activity();

create or replace function public.log_project_member_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
  v_artist_id uuid;
  v_project_name text;
  v_artist_name text;
begin
  if tg_op = 'INSERT' then
    v_project_id := new.project_id;
    v_artist_id := new.artist_id;
  else
    v_project_id := old.project_id;
    v_artist_id := old.artist_id;
  end if;

  select p.song_name into v_project_name
  from public.projects p
  where p.id = v_project_id;
  if not found then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  select a.stage_name into v_artist_name
  from public.artists a
  where a.id = v_artist_id;

  perform public.record_activity(
    auth.uid(),
    case when tg_op = 'INSERT' then 'project_member_added' else 'project_member_removed' end,
    'project',
    v_project_id,
    v_project_name,
    jsonb_build_object('member_name', coalesce(v_artist_name, 'Unknown artist'), 'artist_id', v_artist_id)
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.log_project_member_activity() from public, anon, authenticated;
drop trigger if exists project_members_activity_log on public.project_members;
create trigger project_members_activity_log
  after insert or delete on public.project_members
  for each row execute function public.log_project_member_activity();

create or replace function public.log_profile_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_changed_fields text[] := array[]::text[];
  v_old_role_name text;
  v_new_role_name text;
begin
  if tg_op = 'INSERT' then
    perform public.record_activity(
      coalesce(auth.uid(), new.id),
      'member_joined',
      'member',
      new.id,
      new.stage_name,
      '{}'::jsonb
    );
    return new;
  end if;

  v_actor_id := auth.uid();
  if old.username is distinct from new.username then
    v_changed_fields := array_append(v_changed_fields, 'username');
  end if;
  if old.stage_name is distinct from new.stage_name then
    v_changed_fields := array_append(v_changed_fields, 'stage_name');
  end if;
  if old.avatar_url is distinct from new.avatar_url then
    v_changed_fields := array_append(v_changed_fields, 'avatar');
  end if;
  if old.artist_id is distinct from new.artist_id then
    v_changed_fields := array_append(v_changed_fields, 'artist_mapping');
  end if;

  if cardinality(v_changed_fields) > 0 then
    perform public.record_activity(
      v_actor_id,
      'member_profile_updated',
      'member',
      new.id,
      new.stage_name,
      jsonb_build_object(
        'old_entity_name', old.stage_name,
        'changed_fields', to_jsonb(v_changed_fields)
      )
    );
  end if;

  if old.role is distinct from new.role then
    select r.name into v_old_role_name from public.roles r where r.id = old.role;
    select r.name into v_new_role_name from public.roles r where r.id = new.role;
    perform public.record_activity(
      v_actor_id,
      'member_role_changed',
      'member',
      new.id,
      new.stage_name,
      jsonb_build_object('old_role', coalesce(v_old_role_name, old.role), 'new_role', coalesce(v_new_role_name, new.role))
    );
  end if;

  if old.status is distinct from new.status then
    perform public.record_activity(
      v_actor_id,
      'member_status_changed',
      'member',
      new.id,
      new.stage_name,
      jsonb_build_object('old_status', old.status, 'new_status', new.status)
    );
  end if;
  return new;
end;
$$;

revoke all on function public.log_profile_activity() from public, anon, authenticated;
drop trigger if exists profiles_activity_log on public.profiles;
create trigger profiles_activity_log
  after insert or update on public.profiles
  for each row execute function public.log_profile_activity();
