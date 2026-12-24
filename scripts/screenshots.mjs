// Pictures of the built page showing the recorded session; no mixnet, no network.
// node scripts/screenshots.mjs [folder] [light|dark]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [dir = 'evidence/screenshots', colorScheme = 'light'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '8796' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  for (const [name, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
    ['desktop', { viewport: { width: 1280, height: 800 } }],
  ]) {
    const page = await (await browser.newContext({ ...options, colorScheme })).newPage();
    await page.goto('http://127.0.0.1:8796/');
    await page.click('#demo');
    await page.waitForSelector('#result', { state: 'visible' });
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `${dir}/${name}-top.png` });
    await page.screenshot({ path: `${dir}/${name}-full.png`, fullPage: true });
  }
} finally {
  await browser.close();
  server.kill();
}
