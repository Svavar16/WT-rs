// Drives a headless Chromium-based browser over the DevTools protocol, for the screenshot scripts.
// Uses $BROWSER, $CHROME_BIN or `chromium`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const APP_URL = 'http://localhost:4200/';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts the browser, runs `fn` with a page handle, and always shuts the browser down.
 * The page handle: `send(method, params)`, `js(expression)` (awaited, by value), `click(selector)`,
 * `go(route)` (in-app navigation), `screenshot(file, clip?)` and `setup({ width, height, scale, scheme, language })`.
 */
export async function withPage(fn) {
  const browser = process.env.BROWSER ?? process.env.CHROME_BIN ?? 'chromium';
  const port = 9333;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));
  const proc = spawn(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      try {
        target = await (
          await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
        ).json();
      } catch {
        await sleep(200);
      }
    }
    if (!target) throw new Error(`could not start ${browser}; set BROWSER=/path/to/chrome`);

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data);
      pending.get(msg.id)?.(msg.result);
    });

    const send = (method, params = {}) =>
      new Promise((r) => {
        pending.set(++id, r);
        ws.send(JSON.stringify({ id, method, params }));
      });
    const js = async (expr) =>
      (
        await send('Runtime.evaluate', {
          expression: expr,
          awaitPromise: true,
          returnByValue: true,
        })
      ).result.value;
    const page = {
      send,
      js,
      click: (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.click()`),
      go: async (route) => {
        await js(
          `history.pushState(null, '', '${route}'); dispatchEvent(new PopStateEvent('popstate'))`,
        );
        await sleep(1500);
      },
      screenshot: async (file, clip) => {
        const capture = await send('Page.captureScreenshot', {
          captureBeyondViewport: Boolean(clip),
          ...(clip ? { clip } : {}),
        });
        fs.writeFileSync(file, Buffer.from(capture.data, 'base64'));
      },
      /** Sets the viewport, colour scheme and app language, then (re)loads the app. */
      setup: async ({ width, height, scale = 1, scheme = 'light', language = 'en' }) => {
        await send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: scale,
          mobile: width < 600,
        });
        await send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-color-scheme', value: scheme }],
        });
        await send('Page.navigate', { url: APP_URL });
        await sleep(1000);
        await js(`localStorage.setItem('wt.language', ${JSON.stringify(language)})`);
        await send('Page.navigate', { url: APP_URL });
        await sleep(3500);
      },
    };

    const result = await fn(page);
    ws.close();
    return result;
  } finally {
    proc.kill();
    await sleep(500);
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
