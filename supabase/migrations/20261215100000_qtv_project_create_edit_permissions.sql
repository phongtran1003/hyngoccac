insert into public.role_permissions (role_id, page_key, action_key)
values
  ('qtv', 'projects', 'create'),
  ('qtv', 'projects', 'edit')
on conflict (role_id, page_key, action_key) do nothing;
