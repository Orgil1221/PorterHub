// Signs in on a real Android system, goes on duty, and checks that the position keeps arriving with the screen off.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const APP = 'mn.teeverhub.driver';
const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
const options = { auth: { persistSession: false } };
const admin = createClient(API_URL, SERVICE_ROLE_KEY, options);
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
const shell = (...args) => adb('shell', ...args);

function picture(name) {
  execFileSync('bash', ['-c', 'adb exec-out screencap -p | convert - -resize 360x -quality 55 /tmp/screen.jpg']);
  console.log(`PICTURE ${name} ${execFileSync('base64', ['-w0', '/tmp/screen.jpg'], { encoding: 'utf8' })}`);
}

/** Waits for something on screen whose text or description matches, and returns its centre. */
async function find(pattern, seconds = 40) {
  let xml = '';
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1000)) {
    try {
      shell('uiautomator', 'dump', '/sdcard/ui.xml');
      xml = shell('cat', '/sdcard/ui.xml');
    } catch {
      continue; // The screen was still changing.
    }
    for (const [node] of xml.matchAll(/<node [^>]*>/g)) {
      const value = (key) => node.match(new RegExp(` ${key}="([^"]*)"`))?.[1] ?? '';
      if (!pattern.test(value('text')) && !pattern.test(value('content-desc'))) continue;
      const [x1, y1, x2, y2] = value('bounds').match(/\d+/g).map(Number);
      return [(x1 + x2) >> 1, (y1 + y2) >> 1].map(String);
    }
  }
  picture('missing');
  console.log([...xml.matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]));
  throw new Error(`not on screen: ${pattern}`);
}
const tap = async (pattern) => shell('input', 'tap', ...(await find(pattern)));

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

for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS']) {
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
await find(/Тохирсон уу\?/);
picture('call-question');
await tap(/^Чат$/);
await find(/^Мессеж$|Бүх жолоочид/);
picture('chat');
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
