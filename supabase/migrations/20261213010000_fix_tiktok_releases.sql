-- 20261213010000_fix_tiktok_releases.sql
-- Ban sua loi cho DB da ap 20261213000000_create_tiktok_releases.sql ban cu:
--  * list/get dung pm.member_id (cot da rename thanh artist_id) -> RPC loi, trang trong.
--  * get_tiktok_release thieu project_updated_at -> frontend map loi sau khi upsert.
--  * Trigger chi BEFORE UPDATE: PJ tao da completed va PJ completed truoc do khong co ban ghi.
-- File nay idempotent (create if not exists / or replace / on conflict do nothing),
-- chay lai toan bo dinh nghia da sua + backfill + seed quyen. Chay sau 20261213000000.

-- 1. Bo sung vai tro 'qtv' neu chua ton tai
insert into public.roles (id, name, is_system_admin)
values ('qtv', 'Quan tri vien', false)
on conflict (id) do nothing;

-- 2. Cap nhat check constraint cua role_permissions de cho phep trang tiktok_releases
alter table public.role_permissions
  drop constraint if exists role_permissions_page_action_check;

alter table public.role_permissions
  add constraint role_permissions_page_action_check check (
    (page_key = 'dashboard' and action_key = 'view')
    or (page_key in ('projects', 'vote_statistics') and action_key in ('view', 'create', 'edit', 'delete'))
    or (page_key = 'members' and action_key in ('view', 'edit', 'deactivate', 'assign_role'))
    or (page_key = 'settings' and action_key in ('view', 'edit'))
    or (page_key = 'tiktok_releases' and action_key in ('view', 'create', 'edit', 'delete'))
  );

-- 3. Tao bang tiktok_releases
create table if not exists public.tiktok_releases (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'preparing', 'ready', 'published', 'cancelled')),
  assigned_to uuid references public.profiles(id) on delete set null,
  notes text,
  tiktok_url text,
  published_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tiktok_releases_project_id_unique unique (project_id),
  constraint tiktok_releases_url_check
    check (tiktok_url is null or tiktok_url ~* '^https?://')
);

-- 4. Chi muc
create index if not exists tiktok_releases_project_id_idx on public.tiktok_releases(project_id);
create index if not exists tiktok_releases_status_idx on public.tiktok_releases(status);
create index if not exists tiktok_releases_assigned_to_idx on public.tiktok_releases(assigned_to);

-- 5. Trigger cap nhat updated_at
create or replace function public.set_tiktok_releases_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_tiktok_releases_updated_at on public.tiktok_releases;
create trigger set_tiktok_releases_updated_at
  before update on public.tiktok_releases
  for each row execute function public.set_tiktok_releases_updated_at();

-- 6. Trigger dong bo ban ghi phat hanh voi trang thai hoan thanh cua PJ
-- Ca 2 truong hop: tao PJ da completed (INSERT) va sua PJ sang completed (UPDATE).
-- Neu PJ bi bo hoan thanh (completed -> chua completed) thi xoa ban ghi phat hanh
-- chua dang (pending/preparing/ready/cancelled). Ban ghi da dang TikTok (published)
-- duoc giu lai vi video da phat hanh cong khai.
-- Dung AFTER de new.updated_at da duoc trigger set_projects_updated_at cap nhat.
create or replace function public.create_tiktok_release_on_project_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.completed or new.progress >= 100 then
      insert into public.tiktok_releases (project_id, status, completed_at)
      values (new.id, 'pending', new.updated_at)
      on conflict (project_id) do nothing;
    end if;
  elsif tg_op = 'UPDATE' then
    if (new.completed or new.progress >= 100)
       and not (old.completed or old.progress >= 100) then
      insert into public.tiktok_releases (project_id, status, completed_at)
      values (new.id, 'pending', new.updated_at)
      on conflict (project_id) do nothing;
    elsif not (new.completed or new.progress >= 100)
       and (old.completed or old.progress >= 100) then
      delete from public.tiktok_releases
      where project_id = new.id
        and status <> 'published';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists create_tiktok_release_on_project_completion on public.projects;
create trigger create_tiktok_release_on_project_completion
  after insert or update of completed, progress on public.projects
  for each row
  execute function public.create_tiktok_release_on_project_completion();

-- 7. Bat RLS
alter table public.tiktok_releases enable row level security;

drop policy if exists "TikTok release viewers can read releases" on public.tiktok_releases;
create policy "TikTok release viewers can read releases"
  on public.tiktok_releases for select to authenticated
  using ((select auth.uid()) is not null and public.has_house_permission('tiktok_releases', 'view'));

drop policy if exists "TikTok release creators can insert releases" on public.tiktok_releases;
create policy "TikTok release creators can insert releases"
  on public.tiktok_releases for insert to authenticated
  with check ((select auth.uid()) is not null and public.has_house_permission('tiktok_releases', 'create'));

drop policy if exists "TikTok release editors can update releases" on public.tiktok_releases;
create policy "TikTok release editors can update releases"
  on public.tiktok_releases for update to authenticated
  using (public.has_house_permission('tiktok_releases', 'edit'))
  with check (public.has_house_permission('tiktok_releases', 'edit'));

drop policy if exists "TikTok release deleters can delete releases" on public.tiktok_releases;
create policy "TikTok release deleters can delete releases"
  on public.tiktok_releases for delete to authenticated
  using (public.has_house_permission('tiktok_releases', 'delete'));

grant select, insert, update, delete on public.tiktok_releases to authenticated;

-- 8. RPC: danh sach phat hanh (kem thong tin du an)
create or replace function public.list_tiktok_releases()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', tr.id,
      'project_id', tr.project_id,
      'status', tr.status,
      'assigned_to', tr.assigned_to,
      'notes', tr.notes,
      'tiktok_url', tr.tiktok_url,
      'published_at', tr.published_at,
      'completed_at', tr.completed_at,
      'created_at', tr.created_at,
      'updated_at', tr.updated_at,
      'song_name', p.song_name,
      'start_date', p.start_date,
      'deadline', p.deadline,
      'project_completed', p.completed,
      'project_updated_at', p.updated_at,
      'member_ids', coalesce((
        select jsonb_agg(pm.artist_id order by pm.artist_id)
        from public.project_members pm
        where pm.project_id = p.id
      ), '[]'::jsonb),
      'assigned_to_name', coalesce((
        select p2.stage_name
        from public.profiles p2
        where p2.id = tr.assigned_to
      ), null)
    )
    order by tr.updated_at desc, tr.id
  ), '[]'::jsonb)
  from public.tiktok_releases tr
  join public.projects p on p.id = tr.project_id
  where (select auth.uid()) is not null
    and public.has_house_permission('tiktok_releases', 'view');
$$;

-- 9. RPC: upsert ban ghi phat hanh
create or replace function public.upsert_tiktok_release(
  p_release_id uuid,
  p_project_id uuid,
  p_status text,
  p_assigned_to uuid,
  p_notes text,
  p_tiktok_url text,
  p_published_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_release public.tiktok_releases;
  v_project public.projects;
  v_existing_id uuid;
begin
  -- Phan quyen: cap nhat can 'edit', tao moi can 'create' (hoac 'edit').
  if p_release_id is not null and exists (select 1 from public.tiktok_releases where id = p_release_id) then
    if not public.has_house_permission('tiktok_releases', 'edit') then
      raise exception 'You are not authorized to edit TikTok releases.';
    end if;
  elsif not (
    public.has_house_permission('tiktok_releases', 'create')
    or public.has_house_permission('tiktok_releases', 'edit')
  ) then
    raise exception 'You are not authorized to create TikTok releases.';
  end if;

  if p_project_id is null then
    raise exception 'A project is required to create a TikTok release.';
  end if;

  select * into v_project from public.projects where id = p_project_id;
  if not found then
    raise exception 'This project no longer exists.';
  end if;

  if p_assigned_to is not null and not exists (select 1 from public.profiles where id = p_assigned_to) then
    raise exception 'The assigned member no longer exists.';
  end if;

  if p_status is null or p_status not in ('pending', 'preparing', 'ready', 'published', 'cancelled') then
    raise exception 'Invalid release status.';
  end if;

  if p_status = 'published' then
    if nullif(trim(p_tiktok_url), '') is null then
      raise exception 'TikTok URL is required when publishing.';
    end if;
    if p_published_at is null then
      raise exception 'Published date is required when publishing.';
    end if;
  end if;

  if p_tiktok_url is not null and trim(p_tiktok_url) <> '' then
    if p_tiktok_url !~* '^https?://' then
      raise exception 'TikTok URL must be a valid web address starting with http:// or https://.';
    end if;
  end if;

  if p_release_id is not null and exists (select 1 from public.tiktok_releases where id = p_release_id) then
    v_existing_id := p_release_id;
  else
    -- Tao moi, nhung neu PJ da co ban ghi (vd trigger da tao) thi cap nhat luon thay vi bao loi.
    select id into v_existing_id from public.tiktok_releases where project_id = p_project_id;
  end if;

  if v_existing_id is not null then
    update public.tiktok_releases
    set status = p_status,
        assigned_to = p_assigned_to,
        notes = nullif(trim(p_notes), ''),
        tiktok_url = nullif(trim(p_tiktok_url), ''),
        published_at = p_published_at,
        completed_at = coalesce(completed_at,
          case when v_project.completed or v_project.progress >= 100 then v_project.updated_at end)
    where id = v_existing_id
    returning * into v_release;
  else
    insert into public.tiktok_releases (
      project_id, status, assigned_to, notes, tiktok_url, published_at, completed_at
    )
    values (
      p_project_id, p_status, p_assigned_to, nullif(trim(p_notes), ''),
      nullif(trim(p_tiktok_url), ''), p_published_at,
      case when v_project.completed or v_project.progress >= 100 then v_project.updated_at end
    )
    returning * into v_release;
  end if;

  return public.get_tiktok_release(v_release.id);
end;
$$;

-- 10. RPC: chi tiet mot ban ghi phat hanh
create or replace function public.get_tiktok_release(p_release_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', tr.id,
    'project_id', tr.project_id,
    'status', tr.status,
    'assigned_to', tr.assigned_to,
    'notes', tr.notes,
    'tiktok_url', tr.tiktok_url,
    'published_at', tr.published_at,
    'completed_at', tr.completed_at,
    'created_at', tr.created_at,
    'updated_at', tr.updated_at,
    'song_name', p.song_name,
    'start_date', p.start_date,
    'deadline', p.deadline,
    'project_completed', p.completed,
    'project_updated_at', p.updated_at,
    'member_ids', coalesce((
      select jsonb_agg(pm.artist_id order by pm.artist_id)
      from public.project_members pm
      where pm.project_id = p.id
    ), '[]'::jsonb),
    'assigned_to_name', coalesce((
      select p2.stage_name
      from public.profiles p2
      where p2.id = tr.assigned_to
    ), null)
  )
  from public.tiktok_releases tr
  join public.projects p on p.id = tr.project_id
  where tr.id = p_release_id
    and (select auth.uid()) is not null
    and public.has_house_permission('tiktok_releases', 'view');
$$;

-- 11. RPC: xoa ban ghi phat hanh
create or replace function public.delete_tiktok_release(p_release_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_house_permission('tiktok_releases', 'delete') then
    raise exception 'You are not authorized to delete TikTok releases.';
  end if;
  if not exists (select 1 from public.tiktok_releases where id = p_release_id) then
    raise exception 'This TikTok release record no longer exists.';
  end if;
  delete from public.tiktok_releases where id = p_release_id;
end;
$$;

-- 12. Phan quyen thuc thi RPC
revoke all on function public.list_tiktok_releases() from public, anon;
revoke all on function public.upsert_tiktok_release(uuid, uuid, text, uuid, text, text, timestamptz) from public, anon;
revoke all on function public.get_tiktok_release(uuid) from public, anon;
revoke all on function public.delete_tiktok_release(uuid) from public, anon;
grant execute on function public.list_tiktok_releases() to authenticated;
grant execute on function public.upsert_tiktok_release(uuid, uuid, text, uuid, text, text, timestamptz) to authenticated;
grant execute on function public.get_tiktok_release(uuid) to authenticated;
grant execute on function public.delete_tiktok_release(uuid) to authenticated;
create index if not exists tiktok_releases_created_at_idx on public.tiktok_releases(created_at desc);

-- 13. Quyen mac dinh cho trang phat hanh TikTok (admin van bypass qua is_house_admin)
insert into public.role_permissions (role_id, page_key, action_key)
select r.id, 'tiktok_releases', action_key
from public.roles r
cross join (values ('view'), ('create'), ('edit'), ('delete')) as actions(action_key)
where r.id in ('admin', 'qtv')
on conflict do nothing;

insert into public.role_permissions (role_id, page_key, action_key)
values ('member', 'tiktok_releases', 'view')
on conflict do nothing;

-- 14. Backfill: PJ da hoan thanh truoc khi co tinh nang nay cung phai xuat hien o trang phat hanh
insert into public.tiktok_releases (project_id, status, completed_at)
select p.id, 'pending', p.updated_at
from public.projects p
where p.completed or p.progress >= 100
on conflict (project_id) do nothing;

-- 15. Cho phep nguoi co quyen xem phat hanh TikTok tai danh sach nghe si (tham gia PJ)
create or replace function public.list_artists()
returns table (
  id uuid,
  stage_name text,
  facebook_name text,
  facebook_url text,
  status text,
  username text,
  account_id uuid,
  account_stage_name text,
  account_avatar_url text,
  avatar_path text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.stage_name, a.facebook_name, a.facebook_url, a.status,
    p.username, p.id, p.stage_name, p.avatar_url, a.avatar_path, a.created_at
  from public.artists a
  left join public.profiles p on p.artist_id = a.id
  where (select auth.uid()) is not null
    and (
      public.has_house_permission('members', 'view')
      or public.has_house_permission('projects', 'view')
      or public.has_house_permission('vote_statistics', 'view')
      or public.has_house_permission('tiktok_releases', 'view')
    )
  order by a.stage_name, a.id;
$$;

revoke all on function public.list_artists() from public, anon;
grant execute on function public.list_artists() to authenticated;