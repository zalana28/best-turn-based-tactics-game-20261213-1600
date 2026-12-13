// Headless playtest: loads the game, starts a battle, auto-plays keeper
// activations with the debug hook's greedy policy while enemy AI runs on
// its own timers, and reports progress until the battle ends or the step
// budget runs out. Also checks the title screen and zero console errors.
// Usage: node serve.ts --port 8137 &  then  node tools/playtest.mjs [port] [seed]
import { createRequire } from 'node:module';

const require = createRequire('/home/hatch/.dev-browser/package.json');
const { chromium } = require('playwright');
const port = process.argv[2] || '8137';
const seed = process.argv[3] || '7';

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(err.message));

await page.goto(`http://localhost:${port}/?seed=${seed}&fast=1`, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(600);
console.log('title:', JSON.stringify(await page.evaluate(() => window.__lanternfall.summary())));
await page.evaluate(() => window.__lanternfall.start());
await page.waitForTimeout(400);

// Drive activations inside the page (one evaluate) to avoid CDP polling
// overhead starving the canvas render loop on a small VM.
const result = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let steps = 0;
  for (let i = 0; i < 4000; i++) {
    const s = window.__lanternfall.summary();
    if (s.over) return { steps, summary: s };
    const acted = await window.__lanternfall.autoStep();
    if (acted !== 'not-player-turn') steps += 1;
    else await sleep(120);
  }
  return { steps, summary: window.__lanternfall.summary() };
});
console.log('playtest result:', JSON.stringify(result));
const steps = result.steps;
console.log('keeper activations auto-played:', steps);
console.log('console errors:', errors.length, errors);
await browser.close();
