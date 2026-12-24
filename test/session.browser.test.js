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

// A fresh visitor. `stub` sets how the stand-in tunnel behaves, `stored` what the browser holds.
async function visit({ stub = {}, stored = {} } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const outside = [];
  await context.route((url) => url.origin !== ORIGIN, (route) => { outside.push(route.request().url()); return route.abort(); });
  await context.addInitScript(([options, items]) => {
    window.stubTunnel = options;
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value);
  }, [stub, stored]);
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/`);
  return { page, outside };
}
const phase = (page) => page.getAttribute('#path', 'data-phase');
const reaches = (page, name) => page.waitForFunction((want) => document.getElementById('path').dataset.phase === want, name, { timeout: 30_000 });

test('unfunded session: passing report, one line instead of transfers, valid receipt', async () => {
  const { page, outside } = await visit();
  await page.click('#recipient summary');
  await page.fill('#to', 'not an address');
  await page.click('#run');
  assert.match(await page.textContent('#to-error'), /not a valid address/);
  assert.equal(await phase(page), 'idle');
  await page.fill('#to', '');
  await page.click('#run');
  await page.waitForFunction(() => /receipt signed|session failed/.test(document.getElementById('log').textContent), null, { timeout: 30_000 });
  const log = await page.textContent('#log');
  assert.match(log, /writes skipped/);
  assert.match(log, /receipt signed\. Verdict: PASS/);
  await reaches(page, 'done');
  assert.match(await page.textContent('#state'), /^Done in \d+ s\. The server saw 192\.0\.2\.7\.$/);
  assert.ok(await page.isVisible('#compare'), 'no direct measurement: says how to compare');
  assert.match(await page.textContent('#wallet'), /0 tBNB and 0 WBNB.*no transfer was tried.*@bnbchain_official_bot/s);
  assert.equal(await page.locator('#wallet li').count(), 0);
  assert.doesNotMatch(await page.textContent('#report'), /skipped/);
  assert.equal(await page.locator('#marks [data-state=blocked]').count(), 9);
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

test('the picture and the text follow a session from idle to done', async () => {
  const { page } = await visit({ stub: { setupMs: 700, replyMs: 120 } });
  assert.equal(await phase(page), 'idle');
  assert.match(await page.textContent('#state'), /^Not connected/);
  await page.click('#run');
  assert.equal(await phase(page), 'connecting');
  assert.match(await page.textContent('#state'), /Connecting to the mixnet.*about 8 s/);
  assert.match(await page.textContent('#timer'), /^\d+ s$/);
  assert.ok(await page.isDisabled('#demo'), 'a recording cannot start inside a live run');
  await reaches(page, 'sending');
  assert.match(await page.textContent('#state'), /echo service.*first request to a server takes about 9 to 18 s/i);
  assert.equal(await page.getAttribute('#path', 'data-answer'), null, 'the BNB node is not lit by the echo service');
  await page.waitForFunction(() => /BSC testnet\.$/.test(document.getElementById('state').textContent), null, { timeout: 10_000 });
  assert.equal(await page.getAttribute('#path', 'data-answer'), '');
  await reaches(page, 'done');
  assert.equal(await page.textContent('#timer'), '');
  assert.ok(await page.isEnabled('#run'));
});

test('a direct measurement turns the verdict into "not your address"', async () => {
  const baseline = (ip) => ({ 'sealwire.baseline': JSON.stringify({ ip, flows: [], measuredAt: 'now' }) });
  const { page } = await visit({ stored: baseline('198.51.100.9') });
  await page.click('#run');
  await reaches(page, 'done');
  assert.equal(await page.textContent('#report .verdict h3'), 'The server saw 192.0.2.7, not your address (198.x.x.x)');
  assert.ok(!(await page.isVisible('#compare')));

  const same = await visit({ stored: baseline('192.0.2.7') });
  await same.page.click('#run');
  await reaches(same.page, 'failed');
  assert.equal(await same.page.textContent('#report .verdict h3'), 'The server saw your address');
});

test('a tunnel that does not open says so and leaves the page usable', async () => {
  const { page, outside } = await visit({ stub: { setupError: 'no gateway' } });
  await page.click('#run');
  await reaches(page, 'failed');
  assert.match(await page.textContent('#state'), /Could not connect to the mixnet: no gateway\. Reload/);
  assert.equal(await page.getAttribute('#path', 'data-tunnel'), null);
  assert.ok(!(await page.isVisible('#result')));
  assert.ok(await page.isEnabled('#run'));
  assert.deepEqual(outside, []);
});

test('BNB nodes that do not answer are a failure, not a quiet pass', async () => {
  const { page } = await visit({ stub: { deadHost: 'testnet-rpc' } });
  await page.click('#run');
  await reaches(page, 'failed');
  assert.match(await page.textContent('#state'), /this failed: BSC testnet status; opBNB testnet status/);
  assert.match(await page.textContent('#wallet'), /balance could not be read/);
  assert.equal(await page.getAttribute('#path', 'data-answer'), null);
});

test('funded session: three transfers and the fingerprint, each with its hash', async () => {
  const { page } = await visit({ stub: { funded: true } });
  await page.click('#run');
  await reaches(page, 'done');
  const rows = await page.locator('#wallet li').allTextContents();
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => /success, block 170x[0-9a-f]{64}$/.test(r)), rows.join('\n'));
  assert.match(await page.textContent('#wallet'), /0\.01 tBNB/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'hashes fit a phone');
  await page.click('#verify');
  await page.waitForFunction(() => /anchored digest match/.test(document.getElementById('verify-result').textContent));
});

test('a live run after the recording drops every recording label', async () => {
  const { page } = await visit();
  await page.click('#demo');
  await reaches(page, 'done');
  assert.ok(await page.isVisible('#banner') && await page.isVisible('#result-from'));
  await page.click('#run');
  await page.waitForFunction(() => /^Done in/.test(document.getElementById('state').textContent), null, { timeout: 30_000 });
  assert.ok(!(await page.isVisible('#banner')) && !(await page.isVisible('#result-from')));
  assert.doesNotMatch(await page.textContent('main'), /in the recording/i);
});
