// Screenshot shooter: renders the four staged ?shot= scenes at 1280x720
// with Playwright's headless Chromium and writes JPEGs to screenshots/.
// Usage: node serve.ts --port 8137 &  then  node tools/shots.mjs [port]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/home/hatch/.dev-browser/package.json');
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const entry = join(here, '..');
const port = process.argv[2] || '8137';
const shots = JSON.parse(readFileSync(join(entry, 'shots.json'), 'utf8'));

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(err.message));
for (const shot of shots) {
  await page.goto(`http://localhost:${port}/${shot.query}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__shotReady === true, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(entry, 'screenshots', shot.name), type: 'jpeg', quality: 85, timeout: 90000 });
  console.log('shot ok:', shot.name, JSON.stringify(await page.evaluate(() => window.__lanternfall.summary())));
}
console.log('console errors:', errors.length, errors);
await browser.close();
