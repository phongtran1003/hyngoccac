-- Storage usage overview (admin only): database size, per-table size, and Storage bucket usage.
create or replace function public.get_storage_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_house_admin() then
    raise exception 'Only an administrator can view storage usage.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'tables', coalesce((
      select jsonb_agg(t order by t.bytes desc)
      from (
        select
          c.relname as name,
          pg_total_relation_size(c.oid)::bigint as bytes,
          greatest(c.reltuples, 0)::bigint as row_estimate
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
      ) t
    ), '[]'::jsonb),
    'storage_bytes', coalesce((
      select sum(coalesce((o.metadata ->> 'size')::bigint, 0))
      from storage.objects o
    ), 0),
    'storage_objects', coalesce((select count(*) from storage.objects), 0),
    'buckets', coalesce((
      select jsonb_agg(b order by b.bytes desc)
      from (
        select
          o.bucket_id as name,
          count(*)::bigint as objects,
          coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint as bytes
        from storage.objects o
        group by o.bucket_id
      ) b
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_storage_usage() from public, anon;
grant execute on function public.get_storage_usage() to authenticated;
