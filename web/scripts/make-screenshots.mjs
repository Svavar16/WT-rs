#!/usr/bin/env node
// Takes the install-sheet screenshots (public/screenshots) from the mock app and lists them in the manifest.
// Needs `make dev_mock` running on :4200, a Chromium-based browser and ImageMagick 7 (`magick`).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withPage } from './cdp.mjs';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(web, 'public/screenshots');
const manifestFile = path.join(web, 'public/manifest.webmanifest');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'screenshots-'));

// Android shows `narrow` shots in its install sheet, desktop Chrome shows `wide` ones.
const phone = { width: 390, height: 844, scale: 2, formFactor: 'narrow' };
const desktop = { width: 1280, height: 800, scale: 1, formFactor: 'wide' };
const shots = [
  {
    name: 'dashboard',
    device: phone,
    scheme: 'light',
    label: 'Weight and BMI charts with your goal',
  },
  { name: 'list', device: phone, scheme: 'light', label: 'Every weigh-in, newest first' },
  { name: 'add', device: phone, scheme: 'light', label: 'Add a weigh-in in a few taps' },
  { name: 'dashboard-dark', device: phone, scheme: 'dark', label: 'Dark mode' },
  { name: 'dashboard-wide', device: desktop, scheme: 'light', label: 'Your progress at a glance' },
  { name: 'dashboard-wide-dark', device: desktop, scheme: 'dark', label: 'Dark mode' },
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

await withPage(async ({ click, go, screenshot, setup }) => {
  for (const shot of shots) {
    await setup({ ...shot.device, scheme: shot.scheme, language: 'en' });
    if (shot.name === 'list') await go('/list');
    // A year shows the trend towards the goal better than the default three months.
    if (shot.name.startsWith('dashboard')) {
      await click('[data-action="range-1y"] button');
      await sleep(800);
    }
    if (shot.name === 'add') {
      await click('[data-action="add-weight"]');
      await sleep(800);
    }
    const png = path.join(tmp, `${shot.name}.png`);
    await screenshot(png);
    execFileSync('magick', [png, '-quality', '82', path.join(outDir, `${shot.name}.webp`)]);
    console.log(`ok   ${shot.name}`);
  }
});
fs.rmSync(tmp, { recursive: true, force: true });

const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
manifest.screenshots = shots.map(({ name, device, label }) => ({
  src: `screenshots/${name}.webp`,
  sizes: `${device.width * device.scale}x${device.height * device.scale}`,
  type: 'image/webp',
  form_factor: device.formFactor,
  label,
}));
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\n${shots.length} screenshots in public/screenshots, listed in the manifest`);
