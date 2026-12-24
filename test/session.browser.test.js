// A whole session on the built page with a stand-in for the mixnet client: the log, the
// report, the downloads and the receipt. It says nothing about the mixnet itself.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { verifyReceipt } from '../src/core/receipt.js';

const ORIGIN = 'http://127.0.0.1:8795';
let server;
let browser;

before(async () => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { env: { ...process.env, STUB_TUNNEL: 'test/stub-tunnel.js' } });
  server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '8795', DIR: 'dist-test' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => server.stdout.once('data', resolve));
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
});
after(async () => { await browser?.close(); server?.kill(); });

test('unfunded session: passing report, skipped writes, valid receipt', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const outside = [];
  await context.route((url) => url.origin !== ORIGIN, (route) => { outside.push(route.request().url()); return route.abort(); });
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/`);
  await page.fill('#to', 'not an address');
  await page.click('#run');
  await page.waitForFunction(() => /not a valid address/.test(document.getElementById('log').textContent));
  await page.fill('#to', '');
  await page.click('#run');
  await page.waitForFunction(() => /receipt signed|session failed/.test(document.getElementById('log').textContent), null, { timeout: 30_000 });
  const log = await page.textContent('#log');
  assert.match(log, /writes skipped/);
  assert.match(log, /receipt signed\. Verdict: PASS/);
  const save = async (name) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click(`#save-${name.replace('.', '-')}`)]);
    return readFileSync(await download.path(), 'utf8');
  };
  const receipt = JSON.parse(await save('receipt.json'));
  assert.deepEqual(await verifyReceipt(receipt), { ok: true, problems: [] });
  const report = JSON.parse(await save('report.json'));
  assert.equal(report.unexplained, 0);
  assert.ok(report.latency.length >= 3);
  assert.match(await save('report.html'), /Every flow/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'fits a phone');
  assert.deepEqual(outside, []);
});
