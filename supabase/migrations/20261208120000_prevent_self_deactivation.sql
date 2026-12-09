create or replace function public.prevent_self_deactivation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
    and old.id = (select auth.uid()) then
    raise exception 'You cannot deactivate your own account.';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_self_deactivation() from public, anon;
grant execute on function public.prevent_self_deactivation() to authenticated;

drop trigger if exists prevent_self_deactivation on public.profiles;
create trigger prevent_self_deactivation
  before update of status on public.profiles
  for each row execute function public.prevent_self_deactivation();
