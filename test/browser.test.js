// The built page in a real browser, with no mixnet: every direct route is refused and
// nothing reaches another origin. Set CHROME to a Chromium binary if playwright has none.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { signReceipt } from '../src/core/receipt.js';

const ORIGIN = 'http://127.0.0.1:8798';
let server;
let browser;
let page;
const outside = [];

before(async () => {
  server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '8798' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => server.stdout.once('data', resolve));
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Anything that gets past the page to another origin lands here and is cut.
  await context.route((url) => url.origin !== ORIGIN, (route) => { outside.push(route.request().url()); return route.abort(); });
  page = await context.newPage();
  await page.goto(`${ORIGIN}/`);
});
after(async () => { await browser?.close(); server?.kill(); });

test('every leak probe is blocked and nothing leaves the page', async () => {
  const sockets = [];
  page.on('websocket', (ws) => sockets.push(ws.url()));
  await page.click('#leak');
  await page.waitForFunction(() => document.getElementById('log').textContent.trim().endsWith('done'), null, { timeout: 20_000 });
  const lines = (await page.textContent('#log')).split('\n').filter((l) => l.includes(': '));
  assert.equal(lines.length, 9);
  assert.ok(lines.every((l) => l.endsWith(': blocked')), lines.join('\n'));
  assert.deepEqual(outside, []);
  assert.deepEqual(sockets, []);
});

test('the policy, not only the page code, refuses a direct RPC request', async () => {
  // A frame-free worker has the unpatched fetch and the page's policy.
  const answer = await page.evaluate(() => new Promise((resolve) => {
    const source = "fetch('https://bsc-testnet-rpc.publicnode.com', { method: 'POST' }).then(() => postMessage('sent'), () => postMessage('refused'))";
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    worker.onmessage = (e) => resolve(e.data);
  }));
  assert.equal(answer, 'refused');
  assert.deepEqual(outside, []);
});

test('a receipt is verified on the page and an edited one is rejected', async () => {
  const account = privateKeyToAccount(generatePrivateKey());
  const receipt = await signReceipt({ wallet: account.address, session: { flows: [] }, anchor: null }, account);
  await page.fill('#verify-input', JSON.stringify(receipt));
  await page.click('#verify');
  await page.waitForFunction(() => document.getElementById('verify-result').textContent.startsWith('Valid'));
  receipt.body.session.flows.push({ url: 'x' });
  await page.fill('#verify-input', JSON.stringify(receipt));
  await page.click('#verify');
  await page.waitForFunction(() => document.getElementById('verify-result').textContent.startsWith('Invalid'));
});

const recorded = JSON.parse(readFileSync(new URL('../web/recorded.json', import.meta.url), 'utf8'));
test('demo mode replays the recording, says so, and sends nothing', { skip: !recorded && 'no recording bundled' }, async () => {
  await page.click('#demo');
  assert.match(await page.textContent('#banner'), /^DEMO: a recording/);
  assert.ok(await page.isVisible('#banner'));
  assert.equal(await page.textContent('#log'), recorded.log.join('\n'));
  assert.ok(await page.isVisible('#result'));
  await page.click('#verify');
  await page.waitForFunction(() => document.getElementById('verify-result').textContent.startsWith('Valid'));
  assert.equal(await page.textContent('#state'), 'not connected');
  assert.deepEqual(outside, []);
});

test('the page fits a phone', async () => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
});
