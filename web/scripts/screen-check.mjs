#!/usr/bin/env node
// Screenshots every screen at a given width and fails if anything overflows horizontally.
// Needs `make dev_mock` running on :4200 and a Chromium-based browser. Usage:
//   node scripts/screen-check.mjs [width=375] [light|dark] [outDir=/tmp/screens] [en|is]
//   BROWSER=/path/to/chrome node scripts/screen-check.mjs 375 dark
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep, withPage } from './cdp.mjs';

const [width = 375, scheme = 'light', outDir = path.join(os.tmpdir(), 'screens'), language = 'en'] =
  process.argv.slice(2).map((a, i) => (i === 0 ? Number(a) : a));
fs.mkdirSync(outDir, { recursive: true });
let failures = 0;

await withPage(async ({ js, click, go, screenshot, setup }) => {
  const shot = async (name) => {
    const result = await js(`(() => {
      const w = document.documentElement.clientWidth;
      const bad = [...document.querySelectorAll('body *')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w + 1 || r.left < -1); })
        .map((e) => e.tagName.toLowerCase() + ' (right ' + Math.round(e.getBoundingClientRect().right) + 'px)');
      return { scroll: document.documentElement.scrollWidth, w, bad: bad.slice(0, 4) };
    })()`);
    const ok = result.scroll <= result.w && result.bad.length === 0;
    if (!ok) failures++;
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(12)} ${ok ? '' : `page ${result.scroll}px > ${result.w}px: ${result.bad.join(', ')}`}`,
    );
    // Whole page, not just the first screenful, so content further down is checked too.
    const height = await js('document.documentElement.scrollHeight');
    await screenshot(path.join(outDir, `${width}-${scheme}-${language}-${name}.png`), {
      x: 0,
      y: 0,
      width,
      height,
      scale: 1,
    });
  };

  await setup({ width, height: 812, scheme, language });
  await shot('dashboard');
  await click('[data-action="nav-menu"]');
  await sleep(500);
  await shot('menu');
  await click('.cdk-overlay-backdrop');
  await sleep(400);
  await click('[data-action="add-weight"]');
  await sleep(800);
  await shot('dialog');
  await click('mat-dialog-actions button');
  await sleep(600);
  await go('/list');
  await shot('list');
  await go('/routine');
  await shot('routine');
  await click('[data-action="edit-weight"]');
  await sleep(400);
  await shot('routine-edit');
  await click('[data-action="cancel-weight"]');
  await go('/profile');
  await shot('profile');
  await click('[data-action="logout"]');
  await sleep(1500);
  await shot('login');
  await click('[data-action="nav-menu"]');
  await sleep(500);
  await shot('menu-logged-out');
  await click('.cdk-overlay-backdrop');
  await sleep(400);
  await go('/register');
  await shot('register');
  // Leave the mock signed in again for whoever uses it next.
  await go('/login');
  await js(`(() => {
    const set = (n, v) => { const i = document.querySelector('input[formcontrolname="' + n + '"]'); i.value = v; i.dispatchEvent(new Event('input')); };
    set('email', 'test'); set('password', 'test');
    document.querySelector('button[type="submit"]').click();
  })()`);
  await sleep(1500);
});

console.log(`\nScreenshots in ${outDir}`);
process.exit(failures ? 1 : 0);
