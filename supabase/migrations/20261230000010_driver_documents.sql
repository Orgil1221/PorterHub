-- Driver verification: the driver sends photos of their driving licence and vehicle certificate, an admin compares
-- them with the profile, and customers see a mark on the drivers who passed.
-- The photos are personal documents: only their driver and the admins can open them, and the website's server deletes
-- them as soon as an admin has decided. What stays is the decision.
create table public.driver_documents (
  driver_id uuid primary key references public.drivers (id) on delete cascade,
  license_path text not null,
  certificate_path text not null,
  state text not null default 'pending' check (state in ('pending', 'verified', 'rejected')),
  note text check (char_length(note) <= 300), -- shown to the driver
  -- Changes whenever the photos or the profile they are compared with change, so an admin cannot decide on an old view.
  submitted_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz
);
create index driver_documents_waiting on public.driver_documents (submitted_at) where state = 'pending';

alter table public.driver_documents enable row level security;
revoke all on public.driver_documents from anon, authenticated;
grant all on public.driver_documents to service_role;
grant select on public.driver_documents to authenticated;
create policy "drivers read their own documents" on public.driver_documents
  for select to authenticated using (driver_id = (select auth.uid()));

-- Not public, unlike truck-photos: files open only for their owner or through a short-lived link from the server.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-documents', 'driver-documents', false, 5242880, array['image/jpeg']);

create function public.may_add_document() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.drivers d where d.id = auth.uid() and d.approval <> 'blocked')
     and not exists (select 1 from public.driver_documents v where v.driver_id = auth.uid() and v.state = 'verified')
     and (select count(*) from storage.objects o
           where o.bucket_id = 'driver-documents' and (storage.foldername(o.name))[1] = auth.uid()::text) < 6;
$$;

create policy "drivers add their own documents" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.may_add_document());
create policy "drivers see their own documents" on storage.objects
  for select to authenticated
  using (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "drivers remove their own documents" on storage.objects
  for delete to authenticated
  using (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Driver app: hands in two uploaded photos, or replaces the ones handed in before.
create function public.submit_documents(p_license_path text, p_certificate_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := auth.uid();
begin
  if not exists (select 1 from public.drivers where id = v_id and approval <> 'blocked') then
    raise exception 'not_registered';
  end if;
  if p_license_path = p_certificate_path or (
    select count(*) from storage.objects o
     where o.bucket_id = 'driver-documents' and o.name in (p_license_path, p_certificate_path)
       and (storage.foldername(o.name))[1] = v_id::text) <> 2
  then raise exception 'bad_document_path'; end if;

  insert into public.driver_documents as v (driver_id, license_path, certificate_path)
  values (v_id, p_license_path, p_certificate_path)
  on conflict (driver_id) do update set
    license_path = excluded.license_path, certificate_path = excluded.certificate_path,
    state = 'pending', note = null, submitted_at = clock_timestamp(), reviewed_at = null
  where v.state <> 'verified';
  if not found then raise exception 'already_verified'; end if;
end;
$$;

-- Admin page: p_submitted is the submitted_at the admin was looking at. Turning down a verified driver takes the mark away.
create function public.review_documents(p_driver uuid, p_submitted timestamptz, p_verified boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_verified is null or (not p_verified and coalesce(btrim(p_note), '') = '') then raise exception 'note_required'; end if;
  update public.driver_documents
     set state = case when p_verified then 'verified' else 'rejected' end,
         note = case when not p_verified then btrim(p_note) end, reviewed_at = now()
   where driver_id = p_driver and submitted_at = p_submitted;
  if not found then raise exception 'documents_changed'; end if;
end;
$$;

-- The mark is about this person and this truck. After a change the driver sends the documents again.
create function public.recheck_documents() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.driver_documents
     set submitted_at = clock_timestamp(),
         note = case when state = 'verified' then 'Нэр эсвэл машины мэдээлэл өөрчлөгдсөн тул бичиг баримтаа дахин илгээнэ үү.' end,
         state = case when state = 'verified' then 'rejected' else state end
   where driver_id = new.id and state <> 'rejected';
  return null;
end;
$$;
create trigger drivers_recheck_documents after update on public.drivers
  for each row when ((old.name, old.plate, old.vehicle_type) is distinct from (new.name, new.plate, new.vehicle_type))
  execute function public.recheck_documents();

-- As before, with the mark.
drop function public.nearby_trucks(double precision, double precision, text);
create function public.nearby_trucks(p_lat double precision, p_lng double precision, p_type text default null)
returns table (id uuid, name text, vehicle_type text, vehicle_model text, body text, insured boolean, verified boolean,
               photo_path text, lat double precision, lng double precision, distance_m integer, rating numeric, ratings bigint)
language sql stable security definer set search_path = '' as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select d.id, d.name, d.vehicle_type, d.vehicle_model, d.body, d.insured,
         exists (select 1 from public.driver_documents v where v.driver_id = d.id and v.state = 'verified'),
         d.photo_path,
         extensions.st_y(l.position::extensions.geometry), extensions.st_x(l.position::extensions.geometry),
         extensions.st_distance(l.position, me.g)::integer, r.average, r.total
    from me, public.drivers d join public.driver_locations l on l.driver_id = d.id
    cross join lateral (
      select round(avg(c.rating), 1) as average, count(c.rating) as total
        from public.calls c where c.driver_id = d.id
    ) r
   where d.approval = 'approved' and d.status = 'free'
     and l.updated_at > now() - public.stale_after()
     and (p_type is null or d.vehicle_type = p_type)
     and extensions.st_dwithin(l.position, me.g, 50000)
   order by extensions.st_distance(l.position, me.g)
   limit 50;
$$;

revoke execute on function
  public.may_add_document(), public.submit_documents(text, text), public.recheck_documents(),
  public.review_documents(uuid, timestamptz, boolean, text), public.nearby_trucks(double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.may_add_document(), public.submit_documents(text, text) to authenticated;
grant execute on function
  public.review_documents(uuid, timestamptz, boolean, text), public.nearby_trucks(double precision, double precision, text)
  to service_role;
