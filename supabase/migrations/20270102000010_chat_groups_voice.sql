-- Drivers' chat: groups, voice messages and reactions.
-- A message without a group is for every driver, as before. Groups are changed only through the functions below.

create table public.chat_groups (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  emoji text not null default '🚚' check (char_length(emoji) between 1 and 8),
  owner_id uuid references public.drivers (id) on delete set null,
  created_at timestamptz not null default now()
);
create index chat_groups_owner on public.chat_groups (owner_id, created_at);

create table public.chat_members (
  group_id bigint not null references public.chat_groups (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, driver_id)
);
create index chat_members_driver on public.chat_members (driver_id);

alter table public.messages
  add column group_id bigint references public.chat_groups (id) on delete cascade,
  add column audio_path text,
  add column audio_seconds smallint,
  add column audio_levels smallint[];
alter table public.messages drop constraint messages_body_check;
alter table public.messages add constraint messages_content check (
  case when audio_path is null
    then char_length(btrim(body)) between 1 and 500 and audio_seconds is null and audio_levels is null
    else body = '' and audio_seconds is not null and audio_seconds between 1 and 60
      and audio_path ~ '^[0-9a-f-]{36}/[0-9a-z-]{1,60}\.m4a$'
      and (audio_levels is null or cardinality(audio_levels) <= 40)
  end
);
create index messages_group on public.messages (group_id, id desc);
create unique index messages_audio on public.messages (audio_path) where audio_path is not null;

create table public.message_reactions (
  message_id bigint not null references public.messages (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '😂', '❤️', '🔥', '🙏', '😮')),
  primary key (message_id, driver_id, emoji)
);

alter table public.chat_groups enable row level security;
alter table public.chat_members enable row level security;
alter table public.message_reactions enable row level security;
revoke all on public.chat_groups, public.chat_members, public.message_reactions from anon, authenticated;
grant all on public.chat_groups, public.chat_members, public.message_reactions to service_role;

----------------------------------------------------------------------------------------------------
-- Who reads and writes what
----------------------------------------------------------------------------------------------------

/* True for the chat of all drivers (no group) and for groups this driver is in. Always false unless approved. */
create function public.in_chat(p_group bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_approved_driver()
     and (p_group is null
          or exists (select 1 from public.chat_members m where m.group_id = p_group and m.driver_id = auth.uid()));
$$;

drop policy "approved drivers read the chat" on public.messages;
create policy "approved drivers read their chats" on public.messages
  for select to authenticated using (public.in_chat(group_id));

grant insert (group_id, audio_path, audio_seconds, audio_levels) on public.messages to authenticated;
drop policy "approved drivers write as themselves" on public.messages;
create policy "approved drivers write as themselves" on public.messages
  for insert to authenticated
  with check (driver_id = (select auth.uid()) and public.in_chat(group_id)
              and (audio_path is null or split_part(audio_path, '/', 1) = (select auth.uid())::text));

grant select, delete on public.message_reactions to authenticated;
grant insert (message_id, driver_id, emoji) on public.message_reactions to authenticated;
-- The inner look at messages follows the rules for messages, so a reaction is as visible as its message.
create policy "drivers see reactions to messages they see" on public.message_reactions
  for select to authenticated using (exists (select 1 from public.messages m where m.id = message_id));
create policy "drivers react as themselves" on public.message_reactions
  for insert to authenticated
  with check (driver_id = (select auth.uid()) and exists (select 1 from public.messages m where m.id = message_id));
create policy "drivers take back their reactions" on public.message_reactions
  for delete to authenticated using (driver_id = (select auth.uid()));

alter publication supabase_realtime add table public.message_reactions;

----------------------------------------------------------------------------------------------------
-- Voice files: private. A driver uploads into their own folder; whoever sees the message can listen.
----------------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-messages', 'voice-messages', false, 1048576, array['audio/mp4']);

create function public.can_hear(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.messages m where m.audio_path = p_name and public.in_chat(m.group_id));
$$;

create function public.is_sent_voice(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.messages m where m.audio_path = p_name);
$$;

-- A sent recording cannot be replaced by another, and only a few files may wait for their message.
create function public.may_add_voice(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_approved_driver()
     and not public.is_sent_voice(p_name)
     and (select count(*) from storage.objects o
           where o.bucket_id = 'voice-messages' and (storage.foldername(o.name))[1] = auth.uid()::text
             and o.created_at > now() - interval '1 hour'
             and not public.is_sent_voice(o.name)) < 10;
$$;

create policy "drivers add their own voice" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'voice-messages' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.may_add_voice(name));
create policy "drivers hear the voice in their chats" on storage.objects
  for select to authenticated
  using (bucket_id = 'voice-messages'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or public.can_hear(name)));
-- While its message stands the recording stays too, as others may have reported it. It can go with the account.
create policy "drivers remove their unsent voice" on storage.objects
  for delete to authenticated
  using (bucket_id = 'voice-messages' and (storage.foldername(name))[1] = (select auth.uid())::text
         and not public.is_sent_voice(name));

----------------------------------------------------------------------------------------------------
-- Groups
----------------------------------------------------------------------------------------------------

/* Everyone who can be in a chat. No phone numbers. */
create function public.chat_drivers()
returns table (id uuid, name text, vehicle_type text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.name, d.vehicle_type from public.drivers d
   where d.approval = 'approved' and public.is_approved_driver()
   order by d.name;
$$;

/* The chat of all drivers first (id is null), then this driver's groups, the liveliest first. */
create function public.chat_rooms()
returns table (id bigint, name text, emoji text, owner_id uuid, members uuid[], last_message bigint)
language sql stable security definer set search_path = '' as $$
  select r.* from (
    select null::bigint as id, null::text as name, null::text as emoji, null::uuid as owner_id, null::uuid[] as members,
           (select max(m.id) from public.messages m where m.group_id is null) as last_message
    union all
    select g.id, g.name, g.emoji, g.owner_id,
           (select array_agg(m.driver_id order by m.joined_at, d.name) from public.chat_members m
              join public.drivers d on d.id = m.driver_id and d.approval = 'approved' where m.group_id = g.id),
           (select max(m.id) from public.messages m where m.group_id = g.id)
      from public.chat_groups g
     where exists (select 1 from public.chat_members m where m.group_id = g.id and m.driver_id = auth.uid())
  ) r
  where public.is_approved_driver()
  order by r.id is not null, r.last_message desc nulls last, r.id desc;
$$;

create function public.add_to_group(p_group bigint, p_members uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_group is null or not public.in_chat(p_group) then raise exception 'group_not_found'; end if;
  perform 1 from public.chat_groups g where g.id = p_group for update; -- two people adding at once count together
  insert into public.chat_members (group_id, driver_id)
  select p_group, d.id from public.drivers d where d.id = any (p_members) and d.approval = 'approved'
  on conflict do nothing;
  if (select count(*) from public.chat_members m where m.group_id = p_group) > 100 then raise exception 'group_full'; end if;
end;
$$;

create function public.create_group(p_name text, p_emoji text, p_members uuid[]) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not public.is_approved_driver() then raise exception 'not_approved'; end if;
  perform 1 from public.drivers d where d.id = auth.uid() for update; -- so that the limit holds for parallel requests
  if (select count(*) from public.chat_groups g
       where g.owner_id = auth.uid() and g.created_at > now() - interval '1 day') >= 10
  then raise exception 'too_many_groups'; end if;
  insert into public.chat_groups (name, emoji, owner_id) values (btrim(p_name), p_emoji, auth.uid()) returning id into v_id;
  insert into public.chat_members (group_id, driver_id) values (v_id, auth.uid());
  perform public.add_to_group(v_id, p_members);
  return v_id;
end;
$$;

/* Anyone may leave; only the owner may remove someone else. */
create function public.leave_group(p_group bigint, p_driver uuid default auth.uid()) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_group is null or not public.in_chat(p_group) then raise exception 'group_not_found'; end if;
  if p_driver <> auth.uid() and not exists (select 1 from public.chat_groups g where g.id = p_group and g.owner_id = auth.uid())
  then raise exception 'not_owner'; end if;
  delete from public.chat_members m where m.group_id = p_group and m.driver_id = p_driver;
end;
$$;

-- The longest member takes over from an owner who leaves or deletes their account.
create function public.pass_on_group() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.chat_groups g
     set owner_id = (select m.driver_id from public.chat_members m where m.group_id = g.id order by m.joined_at, m.driver_id limit 1)
   where g.id = old.group_id and (g.owner_id = old.driver_id or g.owner_id is null);
  return null;
end;
$$;
create trigger chat_members_owner after delete on public.chat_members
  for each row execute function public.pass_on_group();

----------------------------------------------------------------------------------------------------
-- Reports: only about messages the driver can see; the admin also gets the recording and the group's name
----------------------------------------------------------------------------------------------------

create or replace function public.report_message(p_message bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_approved_driver() then raise exception 'not_approved'; end if;
  insert into public.message_reports (message_id, reporter_id)
  select m.id, auth.uid() from public.messages m where m.id = p_message and public.in_chat(m.group_id)
  on conflict (message_id, reporter_id) do nothing;
end;
$$;

drop function public.reported_messages();
create function public.reported_messages()
returns table (id bigint, body text, created_at timestamptz, reports bigint,
               driver_id uuid, name text, phone text, plate text, approval public.driver_approval,
               audio_path text, group_name text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.body, m.created_at, count(*), d.id, d.name, d.phone, d.plate, d.approval, m.audio_path, g.name
    from public.message_reports r
    join public.messages m on m.id = r.message_id
    join public.drivers d on d.id = m.driver_id
    left join public.chat_groups g on g.id = m.group_id
   where r.resolved_at is null
   group by m.id, d.id, g.id
   order by count(*) desc, m.id desc
   limit 200;
$$;

revoke execute on function public.in_chat(bigint), public.can_hear(text), public.is_sent_voice(text), public.may_add_voice(text), public.chat_drivers(),
  public.chat_rooms(), public.add_to_group(bigint, uuid[]), public.create_group(text, text, uuid[]),
  public.leave_group(bigint, uuid), public.pass_on_group(), public.reported_messages() from public, anon, authenticated;
grant execute on function public.in_chat(bigint), public.can_hear(text), public.is_sent_voice(text), public.may_add_voice(text), public.chat_drivers(),
  public.chat_rooms(), public.add_to_group(bigint, uuid[]), public.create_group(text, text, uuid[]),
  public.leave_group(bigint, uuid) to authenticated;
grant execute on function public.reported_messages() to service_role;
