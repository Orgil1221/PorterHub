// The "TeeverHub Dev" app: opens the demo stored inside it, then follows live changes from a computer.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { find, picture, shell, tap } from './screen.mjs';

const APP = 'mn.teeverhub.driver.dev';
const DRIVER = new URL('..', import.meta.url).pathname;
const SIGN_IN = `${DRIVER}src/screens/SignInScreen.tsx`;

shell('settings', 'put', 'global', 'hide_error_dialogs', '1');
shell('am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
await sleep(20_000);
shell('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');
await find(/^Load embedded bundle$/, 90);
picture('launcher');
await tap(/^Load embedded bundle$/);
await find(/^TeeverHub Жолооч$/, 90);
await find(/^Туршилтын горим/);
picture('embedded');
console.log('the demo inside the app opens without a computer');

shell('am', 'force-stop', APP);
const env = { ...process.env, EXPO_PUBLIC_DEMO: '1', CI: '' };
const server = spawn('npx', ['expo', 'start', '--dev-client', '--offline'], { cwd: DRIVER, env, stdio: ['ignore', 'inherit', 'inherit'], detached: true });
try {
  await sleep(15_000);
  const link = `exp+teeverhub-driver://expo-development-client/?url=${encodeURIComponent('http://10.0.2.2:8081')}`;
  shell('am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${link}'`);
  await find(/^TeeverHub Жолооч$/, 240);
  console.log('the app loads from a computer');
  writeFileSync(SIGN_IN, readFileSync(SIGN_IN, 'utf8').replace('>TeeverHub Жолооч<', '>Шууд өөрчлөлт<'));
  await find(/^Шууд өөрчлөлт$/, 60);
  picture('live');
  console.log('a change on the computer appears by itself');
} finally {
  process.kill(-server.pid); // npx and the server it started; a survivor would keep the workflow step open
}
process.exit(0);
