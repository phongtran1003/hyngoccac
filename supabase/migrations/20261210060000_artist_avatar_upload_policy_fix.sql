drop policy if exists "House managers can upload artist avatars" on storage.objects;
create policy "House managers can upload artist avatars"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and name like 'artists/%'
    and public.has_house_permission('members', 'edit')
  );

drop policy if exists "Restrict artist avatar uploads" on storage.objects;
create policy "Restrict artist avatar uploads"
  on storage.objects as restrictive for insert to public
  with check (
    bucket_id <> 'avatars'
    or name not like 'artists/%'
    or public.has_house_permission('members', 'edit')
  );
