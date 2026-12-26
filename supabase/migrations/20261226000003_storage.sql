-- Truck photos: anyone can view them, a driver can only add or remove files in their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('truck-photos', 'truck-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "drivers add their own photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'truck-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "drivers see their own photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'truck-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "drivers remove their own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'truck-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
