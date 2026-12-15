delete from public.role_permissions
where page_key = 'recording_management';

alter table public.role_permissions
  drop constraint if exists role_permissions_page_action_check;

alter table public.role_permissions
  add constraint role_permissions_page_action_check check (
    (page_key = 'dashboard' and action_key = 'view')
    or (page_key in ('projects', 'votes') and action_key in ('view', 'create', 'edit', 'delete'))
    or (page_key = 'members' and action_key in ('view', 'edit', 'deactivate', 'assign_role'))
    or (page_key = 'settings' and action_key in ('view', 'edit'))
    or (page_key in ('vote_statistics', 'tiktok_releases', 'recordings', 'voice_review')
      and action_key in ('view', 'create', 'edit', 'delete'))
  );
