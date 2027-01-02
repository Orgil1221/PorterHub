// Signs in on a real Android system, goes on duty, and checks that the position keeps arriving with the screen off.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { adb, find, picture, shell, tap } from './screen.mjs';

const APP = 'mn.teeverhub.driver';
const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
const options = { auth: { persistSession: false } };
const admin = createClient(API_URL, SERVICE_ROLE_KEY, options);

async function truckNear(lat, lng, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(3000)) {
    adb('emu', 'geo', 'fix', String(lng), String(lat));
    const { data, error } = await admin.rpc('nearby_trucks', { p_lat: lat, p_lng: lng });
    assert.ifError(error);
    if (data[0]?.distance_m < 100) return;
  }
  throw new Error(`the truck never arrived at ${lat}, ${lng}`);
}

// An approved driver, so the test starts at the sign-in screen and ends up on the map.
const phone = '+97699000001';
const client = createClient(API_URL, ANON_KEY, options);
assert.ifError((await client.auth.signInWithOtp({ phone })).error);
const { data, error } = await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' });
assert.ifError(error);
const profile = { p_name: 'Бат', p_vehicle_type: 'porter', p_vehicle_model: '', p_plate: '1234УБА', p_photo_path: null, p_consent_version: 'test' };
assert.ifError((await client.rpc('save_profile', profile)).error);
assert.ifError((await admin.rpc('set_approval', { p_driver: data.user.id, p_approval: 'approved' })).error);

for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS', 'RECORD_AUDIO']) {
  shell('pm', 'grant', APP, `android.permission.${p}`);
}
// A slow emulator likes to cover the screen with "Pixel Launcher isn't responding".
shell('settings', 'put', 'global', 'hide_error_dialogs', '1');
shell('am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
await sleep(20_000);
shell('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');

await tap(/^Утасны дугаар$|8 оронтой/);
shell('input', 'text', '99000001');
picture('sign-in');
await tap(/^Код авах$/);
await find(/ирсэн 6 оронтой/);
shell('input', 'text', '123456');
await tap(/^Нэвтрэх$/);
console.log('signed in');

await tap(/^Сул$/);
await truckNear(47.9189, 106.9176, 90);
console.log('on the map after going on duty');
await sleep(8000);
picture('on-duty');

shell('input', 'keyevent', 'KEYCODE_HOME');
shell('input', 'keyevent', 'KEYCODE_SLEEP');
await sleep(60_000);
await truckNear(47.905, 106.95, 150);
console.log('position still arrives with the app closed and the screen off');

// A customer leaves an order nearby: the phone must say so with the screen off.
const order = {
  p_caller_hash: 'orderer', p_ip_hash: 'orderer', p_type: 'porter', p_from_lat: 47.905, p_from_lng: 106.95, p_from_label: 'Sansar',
  p_to_lat: 47.87, p_to_lng: 106.82, p_to_label: 'Yarmag', p_distance_m: 14000, p_price_from: 150000, p_price_to: 200000,
  p_helpers: 1, p_cargo: '', p_phone: '88112233',
};
assert.ifError((await admin.rpc('create_order', order)).error);
for (let i = 0; !shell('dumpsys', 'notification', '--noredact').includes('Шинэ захиалга:'); i++) {
  assert.ok(i < 40, 'no notification about the order');
  await sleep(3000);
}
console.log('notification about the new order shown');

// A customer called five minutes ago and the driver has not said how it went.
const calledAt = new Date(Date.now() - 5 * 60_000).toISOString();
const call = { driver_id: data.user.id, caller_hash: 'test', ip_hash: 'test', created_at: calledAt };
assert.ifError((await admin.from('calls').insert(call)).error);
for (let i = 0; !shell('dumpsys', 'notification', '--noredact').includes('Ажилдаа тохирсон уу?'); i++) {
  assert.ok(i < 40, 'no reminder about the call');
  await sleep(3000);
}
console.log('reminder about the call shown');

shell('input', 'keyevent', 'KEYCODE_WAKEUP');
shell('wm', 'dismiss-keyguard');
shell('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');
await find(/^Шинэ захиалга$/);
picture('order');
await tap(/^Авах$/);
await find(/^8811-2233 руу залгах$/);
picture('order-taken');
assert.equal((await admin.rpc('customer_order', { p_caller_hash: 'orderer' })).data[0].state, 'held');
await tap(/^Тохироогүй$/);
console.log('order taken, and given back');
await find(/Тохирсон уу\?/);
picture('call-question');
await tap(/^Чат$/);
await find(/^Мессеж$|Бүх жолоочид/);
// Speak and send: two taps on the same spot. The moving sound bars keep the screen from being read in between.
const talk = await find(/^Дуугаар ярих$/);
shell('input', 'tap', ...talk);
await sleep(5000);
picture('recording');
shell('input', 'tap', ...talk);
let spoken;
for (let i = 0; !spoken; i++) {
  assert.ok(i < 10, 'no voice message arrived');
  await sleep(3000);
  spoken = (await admin.from('messages').select('audio_path, audio_seconds').not('audio_path', 'is', null)).data[0];
}
const file = await admin.storage.from('voice-messages').download(spoken.audio_path);
assert.ifError(file.error);
console.log(`voice message sent: ${spoken.audio_seconds} s, ${file.data.size} bytes`);
assert.ok(spoken.audio_seconds >= 3 && file.data.size > 1000);
await tap(/^Дуут мессеж сонсох/);
await sleep(2000);
picture('chat');
await sleep(8000);
await find(/^Дуут мессеж сонсох/); // it played to the end, without an error
assert.ok(!shell('cat', '/sdcard/ui.xml').includes('тоглуулж чадсангүй'), 'the voice message plays');
await tap(/^Дуут дуудлага$/);
await find(/^Тун удахгүй$/);
picture('call-screen');
await tap(/^Дуудлагын дэлгэцийг хаах$/);
await tap(/^Чатууд/);
await find(/^Бүх жолооч, 1 жолооч$/);
await sleep(1000);
picture('chats');
await tap(/^Шинэ групп$/);
await find(/^Группын нэр$/);
picture('new-group');
await tap(/^Хаах$/);
console.log('voice message played; call and group screens open');
await tap(/^Профайл$/);
await find(/^Дуудлага$/);
picture('profile');
await tap(/^Газрын зураг$/);
await tap(/^Амарсан$/);
await sleep(5000);
const { data: left } = await admin.from('driver_locations').select('driver_id');
assert.deepEqual(left, [], 'going off duty removes the position');
await sleep(40_000);
assert.equal((await admin.from('driver_locations').select('driver_id')).data.length, 0, 'and nothing is sent afterwards');
console.log('off duty stops sharing');
process.exit(0);
