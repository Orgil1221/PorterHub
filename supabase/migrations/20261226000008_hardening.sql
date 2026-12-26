-- Photos: only phone-verified accounts add them, a few at a time, and the photo an admin is reviewing or has
-- approved cannot be swapped for another file under the same name.
create function public.may_add_photo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u
                  where u.id = auth.uid() and u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '')
     and not exists (select 1 from public.drivers d where d.id = auth.uid() and d.approval = 'blocked')
     and (select count(*) from storage.objects o
           where o.bucket_id = 'truck-photos' and (storage.foldername(o.name))[1] = auth.uid()::text) < 5;
$$;
create function public.is_profile_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.drivers d where d.id = auth.uid() and d.photo_path = p_name);
$$;
revoke execute on function public.may_add_photo(), public.is_profile_photo(text) from public, anon, authenticated;
grant execute on function public.may_add_photo(), public.is_profile_photo(text) to authenticated;

drop policy "drivers add their own photos" on storage.objects;
create policy "drivers add their own photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'truck-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.may_add_photo());

drop policy "drivers remove their own photos" on storage.objects;
create policy "drivers remove their own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'truck-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
         and not public.is_profile_photo(name));

-- The codes that stand for a customer's browser and network are only needed for limits, ratings and complaints.
create function public.forget_callers() returns void
language sql security definer set search_path = '' as $$
  update public.calls set caller_hash = '', ip_hash = ''
   where created_at < now() - interval '30 days' and caller_hash <> '';
  update public.reports set caller_hash = ''
   where created_at < now() - interval '30 days' and caller_hash <> '';
$$;
revoke execute on function public.forget_callers() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('forget-callers', '20 19 * * *', 'select public.forget_callers()'); -- 03:20 in Ulaanbaatar
