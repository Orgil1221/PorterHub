-- Run against a database with the migrations applied:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rules.sql
-- Everything is rolled back at the end.
begin;

create function pg_temp.act_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.fails_with(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm like '%' || p_error || '%' then return; end if;
    raise exception 'expected "%" from: % but got: %', p_error, p_sql, sqlerrm;
  end;
  raise exception 'expected "%" but it succeeded: %', p_error, p_sql;
end; $$;

-- Two verified drivers (A near the centre, B further out) and one unverified user.
insert into auth.users (id, aud, role, phone, phone_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', '97688000001', now()),
  ('00000000-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', '97688000002', now()),
  ('00000000-0000-0000-0000-00000000000c', 'authenticated', 'authenticated', '97688000003', null);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.fails_with($$select public.save_profile('Test', 'porter', '', '1234УБА', null, 'v1')$$, 'phone_not_verified');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.fails_with($$select public.save_profile('Bat', 'porter', '', '1234УБА', null, '')$$, 'consent_required');
select pg_temp.fails_with($$select public.save_profile('Bat', 'porter', '', '1234УБА', 'someone-else/x.jpg', 'v1')$$, 'bad_photo_path');
select pg_temp.fails_with($$select public.save_profile('Bat', 'porter', '', '1234УБА', null, 'v1', 'sofa', true)$$, 'drivers_body_check');
select public.save_profile('Bat', 'porter', 'Hyundai', '1234 уба', null, 'v1', 'box', true);
select pg_temp.fails_with($$select public.set_status('free')$$, 'not_approved');
select pg_temp.fails_with($$update public.drivers set approval = 'approved'$$, 'permission denied');
select pg_temp.fails_with($$select public.set_approval('00000000-0000-0000-0000-00000000000a', 'approved')$$, 'permission denied');
select pg_temp.fails_with($$select public.reveal_phone('00000000-0000-0000-0000-00000000000b', 'x', 'ip')$$, 'permission denied');
select pg_temp.fails_with($$insert into public.messages (driver_id, body) values ('00000000-0000-0000-0000-00000000000a', 'hi')$$, 'row-level security');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.save_profile('Dorj', 'bongo', '', '5678УБА', null, 'v1');
do $$ begin assert (select count(*) from public.drivers) = 1, 'a driver sees only their own row'; end $$;

set local role anon;
select pg_temp.fails_with($$select * from public.drivers$$, 'permission denied');
select pg_temp.fails_with($$select * from public.nearby_trucks(47.9, 106.9)$$, 'permission denied');

set local role service_role;
select public.set_approval('00000000-0000-0000-0000-00000000000a', 'approved');
select public.set_approval('00000000-0000-0000-0000-00000000000b', 'approved');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.set_status('free'); select public.update_location(47.9185, 106.9176);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.set_status('free'); select public.update_location(47.9300, 106.9900);
do $$ begin assert (select count(*) from public.fleet()) = 2, 'drivers see each other'; end $$;
insert into public.messages (driver_id, body) values ('00000000-0000-0000-0000-00000000000b', ' Sain uu ');
do $$ begin
  assert (select author_name || ':' || body from public.messages where driver_id = auth.uid()) = 'Dorj:Sain uu', 'author name is filled in';
end $$;
select pg_temp.fails_with($$insert into public.messages (driver_id, body) values ('00000000-0000-0000-0000-00000000000a', 'fake')$$, 'row-level security');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin for i in 1..10 loop insert into public.messages (driver_id, body) values (auth.uid(), 'spam'); end loop; end $$;
select pg_temp.fails_with($$insert into public.messages (driver_id, body) values (auth.uid(), 'spam')$$, 'slow_down');
reset role;
delete from public.messages where body = 'spam';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');

set local role service_role;
do $$ begin
  assert (select array_agg(name) from public.nearby_trucks(47.9185, 106.9176) where name in ('Bat','Dorj')) = array['Bat', 'Dorj'], 'nearest first';
  assert not exists (select 1 from public.nearby_trucks(47.9185, 106.9176, 'bongo') where name = 'Bat'), 'filter by type';
  assert (select body = 'box' and insured from public.nearby_trucks(47.9185, 106.9176) where name = 'Bat'), 'customers see the bed and insurance';
  assert (select body is null and insured is null from public.nearby_trucks(47.9185, 106.9176) where name = 'Dorj'), 'unsaid stays unsaid';
end $$;
select pg_temp.fails_with($$select public.report_driver('00000000-0000-0000-0000-00000000000a', 'caller', 'bad')$$, 'call_first');
do $$ begin
  assert (select phone || plate from public.reveal_phone('00000000-0000-0000-0000-00000000000a', 'caller', 'ip')) = '+976880000011234УБА', 'phone is revealed';
  perform public.reveal_phone('00000000-0000-0000-0000-00000000000a', 'caller', 'ip');
  assert (select count(*) from public.calls where caller_hash = 'caller') = 1, 'a repeat tap is one call';
end $$;
select public.report_driver('00000000-0000-0000-0000-00000000000a', 'caller', 'Ирээгүй');
insert into public.calls (driver_id, caller_hash, ip_hash) select '00000000-0000-0000-0000-00000000000b', 'scraper', 'ip2' from generate_series(1, 20);
select pg_temp.fails_with($$select public.reveal_phone('00000000-0000-0000-0000-00000000000a', 'scraper', 'ip')$$, 'rate_limited');
insert into public.calls (driver_id, caller_hash, ip_hash) select '00000000-0000-0000-0000-00000000000b', 'c' || i, 'ip3' from generate_series(1, 120) i;
select pg_temp.fails_with($$select public.reveal_phone('00000000-0000-0000-0000-00000000000a', 'fresh cookie', 'ip3')$$, 'rate_limited');

-- An unanswered call is mentioned to its driver a few minutes later.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin assert public.update_location(47.9185, 106.9176) is null, 'the call may still be going on'; end $$;
reset role;
update public.calls set created_at = now() - interval '5 minutes' where caller_hash = 'caller';
set local role authenticated;
do $$ begin assert public.update_location(47.9185, 106.9176) = (select id from public.calls), 'time to ask'; end $$;

-- Answering "agreed" makes the driver busy and hides the truck; nobody can answer for someone else.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select set_config('test.call', (select id::text from public.calls limit 1), true);
do $$ begin assert (select count(*) from public.calls where driver_id <> auth.uid()) = 0, 'own calls only'; end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.fails_with(format('select public.answer_call(%s, true)', current_setting('test.call')), 'call_not_found');
select public.answer_call((select id from public.calls), true, 80000);
do $$ begin
  assert (select status from public.drivers) = 'busy', 'agreed means busy';
  assert (select (calls, agreed) = (1, 1) from public.my_stats(1)), 'stats count the job';
  assert (select (count(*), sum(calls), sum(income)) = (7, 1, 80000) from public.my_days(7)), 'daily income';
end $$;
set local role service_role;
do $$ begin
  assert not exists (select 1 from public.nearby_trucks(47.9185, 106.9176) where name = 'Bat'), 'busy trucks are hidden';
  assert (select name || distance_m from public.my_truck(47.9185, 106.9176, 'caller')) = 'Bat0', 'the customer follows the truck they agreed with';
  assert not exists (select 1 from public.my_truck(47.9185, 106.9176, 'someone else')), 'nobody else does';
  update public.drivers set status = 'free' where id = '00000000-0000-0000-0000-00000000000a';
  assert not exists (select 1 from public.my_truck(47.9185, 106.9176, 'caller')), 'the job is over';
  update public.drivers set status = 'busy' where id = '00000000-0000-0000-0000-00000000000a';
end $$;
select pg_temp.fails_with($$select public.reveal_phone('00000000-0000-0000-0000-00000000000a', 'other', 'ip')$$, 'not_available');

-- The customer rates a confirmed job once, an hour later; the driver sees only the average.
do $$ begin assert not exists (select 1 from public.job_to_rate('caller')), 'too early to rate'; end $$;
update public.calls set answered_at = now() - interval '2 hours' where caller_hash = 'caller';
select set_config('test.job', (select id::text from public.job_to_rate('caller')), true);
select pg_temp.fails_with(format($$select public.rate_job(%s, 'someone else', 1)$$, current_setting('test.job')), 'job_not_found');
select public.rate_job(current_setting('test.job')::bigint, 'caller', 4);
select pg_temp.fails_with(format($$select public.rate_job(%s, 'caller', 5)$$, current_setting('test.job')), 'job_not_found');
set local role authenticated;
do $$ begin assert (select (rating, ratings) = (4.0, 1) from public.my_stats(1)), 'average rating'; end $$;
select pg_temp.fails_with($$select rating from public.calls$$, 'permission denied');
set local role service_role;

-- A silent app disappears from the map, and its free time stops 10 minutes after the last signal.
update public.driver_locations set updated_at = now() - interval '40 minutes' where driver_id = '00000000-0000-0000-0000-00000000000b';
update public.free_periods set started_at = now() - interval '60 minutes' where driver_id = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert not exists (select 1 from public.nearby_trucks(47.93, 106.99) where name = 'Dorj'), 'stale trucks are hidden'; end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select free_minutes from public.my_stats(2)) = 30, 'free time is capped'; end $$;
select public.update_location(47.93, 106.99);
do $$ begin assert (select free_minutes from public.my_stats(2)) = 30, 'the gap is not counted after waking up'; end $$;

-- Drivers report chat messages; the admin sees how many did.
select public.report_message((select id from public.messages limit 1));
select public.report_message((select id from public.messages limit 1));
select pg_temp.fails_with($$select * from public.reported_messages()$$, 'permission denied');
select pg_temp.fails_with($$select * from public.admin_summary()$$, 'permission denied');
set local role service_role;
do $$ begin
  assert (select reports = 1 and body = 'Sain uu' from public.reported_messages()), 'one report per driver';
  assert (select agreed_today = 1 and busy_now = 1 from public.admin_summary()), 'summary counts';
end $$;
set local role authenticated;

-- Chat groups: only members read and write them. D is an approved driver who stays outside.
reset role;
insert into auth.users (id, aud, role, phone, phone_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000d', 'authenticated', 'authenticated', '97688000004', now());
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select public.save_profile('Dulam', 'porter', '', '4321УБА', null, 'v1');
select pg_temp.fails_with($$select public.create_group('Яармаг', '🚚', '{}')$$, 'not_approved');
do $$ begin assert not exists (select 1 from public.chat_rooms()) and not exists (select 1 from public.chat_drivers()), 'no chat before approval'; end $$;
set local role service_role;
select public.set_approval('00000000-0000-0000-0000-00000000000d', 'approved');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.fails_with($$select public.create_group('x', '🚚', '{}')$$, 'chat_groups_name_check');
select set_config('test.group', public.create_group(' Яармаг ', '🚚', array['00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c']::uuid[])::text, true);
do $$ begin
  assert (select name || cardinality(members) from public.chat_rooms() where id is not null) = 'Яармаг2', 'the group has the two approved drivers';
  assert (select id is null from public.chat_rooms() limit 1), 'the chat of all drivers comes first';
end $$;
select pg_temp.fails_with($$select * from public.chat_members$$, 'permission denied');
select pg_temp.fails_with($$select * from public.chat_groups$$, 'permission denied');
insert into public.messages (driver_id, body, group_id) values (auth.uid(), 'Нууц', current_setting('test.group')::bigint);
select set_config('test.secret', (select id::text from public.messages where body = 'Нууц'), true);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin assert exists (select 1 from public.messages where body = 'Нууц'), 'a member reads the group'; end $$;
insert into public.message_reactions (message_id, driver_id, emoji) values (current_setting('test.secret')::bigint, auth.uid(), '👍');
select pg_temp.fails_with($$insert into public.message_reactions (message_id, driver_id, emoji) values (current_setting('test.secret')::bigint, auth.uid(), 'abc')$$, 'check');
select pg_temp.fails_with($$insert into public.message_reactions (message_id, driver_id, emoji) values (current_setting('test.secret')::bigint, '00000000-0000-0000-0000-00000000000a', '🔥')$$, 'row-level security');
select pg_temp.fails_with($$select public.leave_group(current_setting('test.group')::bigint, '00000000-0000-0000-0000-00000000000a')$$, 'not_owner');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
do $$ begin
  assert not exists (select 1 from public.messages where body = 'Нууц'), 'an outsider does not read the group';
  assert not exists (select 1 from public.message_reactions), 'nor its reactions';
  assert (select count(*) from public.chat_rooms()) = 1, 'nor knows that it exists';
end $$;
select pg_temp.fails_with($$insert into public.messages (driver_id, body, group_id) values (auth.uid(), 'hi', current_setting('test.group')::bigint)$$, 'row-level security');
select pg_temp.fails_with($$insert into public.message_reactions (message_id, driver_id, emoji) values (current_setting('test.secret')::bigint, auth.uid(), '👍')$$, 'row-level security');
select pg_temp.fails_with($$select public.add_to_group(current_setting('test.group')::bigint, array[auth.uid()])$$, 'group_not_found');
select pg_temp.fails_with($$select public.leave_group(current_setting('test.group')::bigint)$$, 'group_not_found');
select public.report_message(current_setting('test.secret')::bigint);
reset role;
do $$ begin assert not exists (select 1 from public.message_reports where message_id = current_setting('test.secret')::bigint), 'a report needs the message in view'; end $$;

-- Voice: the file sits in the sender's folder, only people in the chat hear it, and a sent one cannot be swapped.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into storage.objects (bucket_id, name) values ('voice-messages', '00000000-0000-0000-0000-00000000000a/v1.m4a');
select pg_temp.fails_with($$insert into storage.objects (bucket_id, name) values ('voice-messages', '00000000-0000-0000-0000-00000000000b/v1.m4a')$$, 'row-level security');
select pg_temp.fails_with($$insert into public.messages (driver_id, body, audio_path, audio_seconds) values (auth.uid(), '', '00000000-0000-0000-0000-00000000000b/v1.m4a', 3)$$, 'row-level security');
select pg_temp.fails_with($$insert into public.messages (driver_id, body, audio_path) values (auth.uid(), '', '00000000-0000-0000-0000-00000000000a/v1.m4a')$$, 'messages_content');
select pg_temp.fails_with($$insert into public.messages (driver_id, body) values (auth.uid(), '')$$, 'messages_content');
insert into public.messages (driver_id, body, group_id, audio_path, audio_seconds, audio_levels)
  values (auth.uid(), '', current_setting('test.group')::bigint, '00000000-0000-0000-0000-00000000000a/v1.m4a', 3, '{10,90}');
do $$ begin assert public.is_sent_voice('00000000-0000-0000-0000-00000000000a/v1.m4a') and not public.may_add_voice('00000000-0000-0000-0000-00000000000a/v1.m4a'), 'sent is final'; end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select count(*) from storage.objects where bucket_id = 'voice-messages') = 1, 'a member hears it'; end $$;
select public.report_message((select id from public.messages where audio_path is not null));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
do $$ begin assert not exists (select 1 from storage.objects where bucket_id = 'voice-messages'), 'an outsider does not'; end $$;
set local role anon;
do $$ begin assert not exists (select 1 from storage.objects where bucket_id = 'voice-messages'), 'nor does a visitor'; end $$;
set local role service_role;
do $$ begin assert (select audio_path || group_name from public.reported_messages() where audio_path is not null) = '00000000-0000-0000-0000-00000000000a/v1.m4aЯармаг', 'the admin can listen'; end $$;

-- The owner removes a member, who then loses the group; a leaving owner passes it on.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.leave_group(current_setting('test.group')::bigint, '00000000-0000-0000-0000-00000000000b');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert not exists (select 1 from public.messages where group_id is not null), 'removed members read nothing';
  assert not exists (select 1 from storage.objects where bucket_id = 'voice-messages'), 'and hear nothing';
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.add_to_group(current_setting('test.group')::bigint, array['00000000-0000-0000-0000-00000000000b']::uuid[]);
select public.leave_group(current_setting('test.group')::bigint);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select owner_id = auth.uid() from public.chat_rooms() where id is not null), 'the next member owns the group'; end $$;
do $$ begin for i in 1..9 loop perform public.create_group('Бүлэг ' || i, '📦', null); end loop; end $$;
select pg_temp.fails_with($$select public.create_group('Бүлэг', '📦', null)$$, 'too_many_groups');
-- Deleting the account passes groups on as well, and takes the driver's messages.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select set_config('test.group2', public.create_group('Дархан', '📦', array['00000000-0000-0000-0000-00000000000b']::uuid[])::text, true);
select public.delete_account();
reset role;
do $$ begin
  assert (select owner_id from public.chat_groups where id = current_setting('test.group2')::bigint) = '00000000-0000-0000-0000-00000000000b', 'the group lives on';
end $$;
delete from public.messages where group_id is not null;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');

-- Customer codes are forgotten after 30 days; the calls themselves still count.
reset role;
insert into public.calls (driver_id, caller_hash, ip_hash, created_at) values
  ('00000000-0000-0000-0000-00000000000b', 'old-caller', 'old-ip', now() - interval '31 days'),
  ('00000000-0000-0000-0000-00000000000b', 'new-caller', 'new-ip', now() - interval '29 days');
select public.forget_callers();
do $$ begin
  assert not exists (select 1 from public.calls where caller_hash = 'old-caller' or ip_hash = 'old-ip'), 'old codes are gone';
  assert exists (select 1 from public.calls where caller_hash = 'new-caller' and ip_hash = 'new-ip'), 'recent codes stay';
end $$;
set local role authenticated;

-- Cargo ads: posted with a verified number, which a driver gets by calling; nobody else sees it.
reset role;
select pg_temp.fails_with($$select public.post_ad('00000000-0000-0000-0000-00000000000c', 'Test', 'Улаанбаатар', '', 'Дархан-Уул', '', public.today_ub(), 'Тавилга', null, null)$$, 'phone_not_verified');
select pg_temp.fails_with($$select public.post_ad('00000000-0000-0000-0000-00000000000a', 'Bat', 'Улаанбаатар', '', 'Дархан-Уул', '', public.today_ub() - 1, 'Тавилга', null, null)$$, 'bad_date');
select set_config('test.ad', public.post_ad('00000000-0000-0000-0000-00000000000a', 'Bat', 'Улаанбаатар', '', 'Дархан-Уул', 'Хонгор', public.today_ub() + 6, 'Тавилга', 'porter', 300000)::text, true);
do $$ begin
  for i in 1..4 loop
    perform public.post_ad('00000000-0000-0000-0000-00000000000a', 'Bat', 'Улаанбаатар', '', 'Төв', '', public.today_ub(), 'Мод', null, null);
  end loop;
end $$;
select pg_temp.fails_with($$select public.post_ad('00000000-0000-0000-0000-00000000000a', 'Bat', 'Улаанбаатар', '', 'Төв', '', public.today_ub(), 'Мод', null, null)$$, 'too_many_ads');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.open_ads()) = 0, 'only approved drivers read ads in the app'; end $$;
select pg_temp.fails_with(format('select public.call_ad(%s)', current_setting('test.ad')), 'not_approved');
select pg_temp.fails_with($$select * from public.cargo_ads$$, 'permission denied');
select pg_temp.fails_with($$select * from public.my_ads('00000000-0000-0000-0000-00000000000a')$$, 'permission denied');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) = 5 and count(phone) = 0 from public.open_ads()), 'no numbers before a call';
  assert public.call_ad(current_setting('test.ad')::bigint) = '+97688000001', 'calling gives the number';
  perform public.call_ad(current_setting('test.ad')::bigint);
  assert (select count(phone) from public.open_ads()) = 1, 'and it stays';
end $$;
select public.report_ad(current_setting('test.ad')::bigint);
reset role;
do $$ begin
  assert (select calls = 1 and state = 'open' from public.my_ads('00000000-0000-0000-0000-00000000000a') where id = current_setting('test.ad')::bigint), 'one driver called';
  assert (select id = current_setting('test.ad')::bigint and reports = 1 from public.admin_ads() limit 1), 'reported ads come first';
  perform public.close_ad('00000000-0000-0000-0000-00000000000b', current_setting('test.ad')::bigint);
  assert (select count(*) from public.public_ads()) = 5, 'only the owner closes an ad';
  perform public.close_ad('00000000-0000-0000-0000-00000000000a', current_setting('test.ad')::bigint);
  assert (select count(*) from public.public_ads()) = 4, 'closed ads are hidden';
  perform public.remove_ad((select max(id) from public.cargo_ads));
  update public.cargo_ads set load_date = public.today_ub() - 31 where id = (select max(id) - 1 from public.cargo_ads);
  assert (select count(*) from public.public_ads()) = 2, 'removed and past ads are hidden';
  perform public.forget_ads();
  assert (select count(*) from public.cargo_ads) = 4, 'old ads are deleted';
end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.fails_with(format('select public.call_ad(%s)', current_setting('test.ad')), 'ad_closed');

-- Orders. Both drivers have a Bongo now: B is free near the pickup, A is free in another district.
reset role;
create function pg_temp.order_as(p_caller text) returns void language sql as $$
  select public.create_order(p_caller, 'ip', 'bongo', 47.93, 106.99, 'Сансар', 47.87, 106.82, 'Яармаг', 8400, 150000, 200000, 1, 'Буйдан', '88112233');
$$;
update public.drivers set vehicle_type = 'bongo' where id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
select pg_temp.fails_with($$select * from public.orders$$, 'permission denied');
select pg_temp.fails_with($$select public.cancel_order('x')$$, 'permission denied');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.set_status('free'); select public.update_location(47.80, 106.70);
set local role service_role;
select pg_temp.order_as('orderer');
select pg_temp.fails_with($$select pg_temp.order_as('orderer')$$, 'order_exists');
do $$ begin
  assert (select state = 'open' and drivers = 1 and driver_phone is null from public.customer_order('orderer')), 'the order waits, one driver is near';
  assert not exists (select 1 from public.customer_order('someone else')), 'orders are private to their customer';
end $$;
select set_config('test.order', (select id::text from public.customer_order('orderer')), true);
set local role authenticated;
do $$ begin assert not exists (select 1 from public.open_orders()), 'far drivers do not see it at first'; end $$;
reset role;
update public.orders set created_at = now() - interval '6 minutes';
set local role authenticated;
do $$ begin assert (select count(*) from public.open_orders()) = 1, 'the whole city sees it later'; end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select from_label || helpers from public.open_orders()) = 'Сансар1', 'the near driver sees it'; end $$;

-- One driver takes it; the other cannot. A refusal offers it again, but not to the one who refused.
select public.take_order(current_setting('test.order')::bigint);
select pg_temp.fails_with($$select public.take_order(current_setting('test.order')::bigint)$$, 'finish_first');
do $$ begin assert (select phone = '88112233' and not agreed from public.my_order()), 'the driver who took it sees the phone'; end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin assert not exists (select 1 from public.open_orders()) and not exists (select 1 from public.my_order()), 'nobody else sees it'; end $$;
select pg_temp.fails_with($$select public.take_order(current_setting('test.order')::bigint)$$, 'order_gone');
set local role service_role;
do $$ begin assert (select state || driver_name from public.customer_order('orderer')) = 'heldDorj', 'the customer sees who took it'; end $$;
select pg_temp.fails_with($$select pg_temp.order_as('orderer')$$, 'order_exists');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.answer_call((select call_id from public.my_order()), false);
do $$ begin assert not exists (select 1 from public.open_orders()) and not exists (select 1 from public.my_order()), 'refused for good'; end $$;
select pg_temp.fails_with($$select public.take_order(current_setting('test.order')::bigint)$$, 'order_gone');

-- Agreeing makes a job like any other; the driver keeps the addresses until it ends.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.take_order(current_setting('test.order')::bigint);
select public.answer_call((select call_id from public.my_order()), true, 160000);
do $$ begin assert (select agreed and to_label = 'Яармаг' from public.my_order()), 'the job keeps its addresses'; end $$;
set local role service_role;
select public.cancel_order('orderer');
do $$ begin
  assert not exists (select 1 from public.customer_order('orderer')), 'no longer an open order';
  assert (select name from public.my_truck(47.93, 106.99, 'orderer')) = 'Bat', 'the customer follows the truck';
  assert (select phone from public.orders where caller_hash = 'orderer') = '88112233', 'an agreed order cannot be cancelled';
end $$;
set local role authenticated;
select public.set_status('free');
do $$ begin assert not exists (select 1 from public.my_order()), 'the phone goes when the job ends'; end $$;

-- A driver who takes an order and stays silent loses it, and a cancelled order is erased and leaves its driver.
set local role service_role;
select pg_temp.order_as('second');
select set_config('test.order', (select id::text from public.customer_order('second')), true);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.take_order(current_setting('test.order')::bigint);
reset role;
update public.calls set created_at = now() - interval '16 minutes' where order_id = current_setting('test.order')::bigint;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.fails_with($$select public.take_order(current_setting('test.order')::bigint)$$, 'order_gone'); -- too far away to see it yet
reset role;
update public.orders set created_at = now() - interval '6 minutes' where id = current_setting('test.order')::bigint;
set local role authenticated;
select public.take_order(current_setting('test.order')::bigint);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
do $$ begin assert not exists (select 1 from public.my_order()), 'the silent driver lost it'; end $$;
set local role service_role;
select public.cancel_order('second');
do $$ begin assert (select phone || cargo || from_label from public.orders where caller_hash = 'second') = '', 'cancelling erases what was written'; end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
do $$ begin assert not exists (select 1 from public.my_order()), 'the driver sees it is gone'; end $$;

-- Nobody took it in time; the customer may order again. Old orders are deleted, their calls stay.
set local role service_role;
select pg_temp.order_as('third');
reset role;
update public.orders set created_at = now() - interval '61 minutes' where caller_hash = 'third';
do $$ begin assert (select state from public.customer_order('third')) = 'expired', 'an hour is the limit'; end $$;
select pg_temp.order_as('third');
do $$ begin assert (select state from public.customer_order('third')) = 'open', 'and it can be sent again'; end $$;

-- A driver who is blocked gives the order back at once; one phone number gets only so many orders an hour.
select set_config('test.order', (select id::text from public.customer_order('third')), true);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.take_order(current_setting('test.order')::bigint);
reset role;
do $$ begin
  assert (select state from public.customer_order('third')) = 'held', 'taken';
  perform public.set_approval('00000000-0000-0000-0000-00000000000b', 'rejected');
  assert (select state from public.customer_order('third')) = 'open', 'given back';
  perform public.set_approval('00000000-0000-0000-0000-00000000000b', 'approved');
end $$;
update public.orders set created_at = now() - interval '2 hours' where caller_hash <> 'third';
select pg_temp.order_as('fourth'); select pg_temp.order_as('fifth');
select pg_temp.fails_with($$select pg_temp.order_as('sixth')$$, 'rate_limited');
-- Nor can a driver go through orders to collect phone numbers.
insert into public.orders (caller_hash, ip_hash, vehicle_type, from_position, to_position, distance_m, phone)
  select 'bulk', 'ip', 'bongo', extensions.st_makepoint(106.99, 47.93), extensions.st_makepoint(106.82, 47.87), 0, '' from generate_series(1, 30);
insert into public.calls (driver_id, caller_hash, ip_hash, order_id, agreed, answered_at)
  select '00000000-0000-0000-0000-00000000000b', 'x', 'x', o.id, false, now() from public.orders o where o.caller_hash = 'bulk';
set local role authenticated;
select public.set_status('free'); select public.update_location(47.93, 106.99);
select pg_temp.fails_with($$select public.take_order((select id from public.open_orders() limit 1))$$, 'too_many_orders');
reset role;

update public.orders set created_at = now() - interval '31 days' where caller_hash = 'orderer';
select public.forget_callers();
do $$ begin
  assert not exists (select 1 from public.orders where caller_hash = 'orderer'), 'old orders are deleted';
  assert exists (select 1 from public.calls where price = 160000 and order_id is null), 'their calls stay';
end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');

-- Editing the profile needs a new approval and drops the position.
select public.save_profile('Dorj', 'bongo', 'Kia', '5678УБА', null, 'v1');
do $$ begin assert (select (approval, status) = ('pending', 'off') from public.drivers), 'edits are reviewed'; end $$;
reset role;
do $$ begin assert not exists (select 1 from public.driver_locations where driver_id = '00000000-0000-0000-0000-00000000000b'), 'position is gone'; end $$;

-- Blocking takes the truck off the map for good.
set local role service_role;
select public.set_approval('00000000-0000-0000-0000-00000000000b', 'blocked', ' Гомдол олон ');
set local role authenticated;
do $$ begin assert (select review_note from public.drivers) = 'Гомдол олон', 'the driver sees why'; end $$;
select pg_temp.fails_with($$select public.save_profile('Dorj', 'bongo', '', '5678УБА', null, 'v1')$$, 'blocked');
select pg_temp.fails_with($$select public.set_status('free')$$, 'not_approved');
select pg_temp.fails_with($$select public.delete_account()$$, 'blocked');
do $$ begin assert (select count(*) from public.fleet()) = 0, 'a blocked driver sees nobody'; end $$;

-- Deleting an account removes every trace of it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.delete_account();
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'user is gone';
  assert not exists (select 1 from public.calls where driver_id = '00000000-0000-0000-0000-00000000000a'), 'calls are gone';
  assert not exists (select 1 from public.cargo_ads), 'ads are gone';
end $$;

rollback;
\echo 'All rules hold.'
