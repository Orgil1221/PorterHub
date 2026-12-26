// Looks at and touches the screen of the running emulator.
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

export const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
export const shell = (...args) => adb('shell', ...args);

export function picture(name) {
  execFileSync('bash', ['-c', 'adb exec-out screencap -p | convert - -resize 360x -quality 55 /tmp/screen.jpg']);
  console.log(`PICTURE ${name} ${execFileSync('base64', ['-w0', '/tmp/screen.jpg'], { encoding: 'utf8' })}`);
}

/** Waits for something on screen whose text or description matches, and returns its centre. */
export async function find(pattern, seconds = 40) {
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
export const tap = async (pattern) => shell('input', 'tap', ...(await find(pattern)));
