-- 20261213020000_remove_tiktok_release_on_project_uncomplete.sql
-- Khi PJ bi bo hoan thanh (completed -> chua completed) o trang quan ly PJ,
-- ban ghi phat hanh TikTok chua dang phai bien mat khoi trang phat hanh.
-- Ban ghi da dang TikTok ('published') duoc giu lai vi video da cong khai.
-- Migration idempotent: thay ham trigger + don ban ghi mo coi hien co.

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

-- Don cac ban ghi mo coi dang ton tai: PJ chua hoan thanh ma van co ban ghi chua dang.
delete from public.tiktok_releases tr
using public.projects p
where p.id = tr.project_id
  and not (p.completed or p.progress >= 100)
  and tr.status <> 'published';
