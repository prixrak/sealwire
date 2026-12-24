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

// What a phone browser leaves of 844 px between its own bars.
const VISIBLE = 664;
test('first screen: what it is, one main button, the route, and its state', async () => {
  for (const id of ['h1', '#run', '#path', '#state']) {
    const box = await page.locator(id).boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= VISIBLE, `${id} ends at ${box.y + box.height}`);
  }
  assert.match(await page.textContent('#state'), /^Not connected/);
  assert.equal(await page.locator('#marks li').count(), 9);
  assert.equal(await page.locator('#marks [data-state=blocked]').count(), 0);
});

test('every leak probe is blocked and nothing leaves the page', async () => {
  const sockets = [];
  page.on('websocket', (ws) => sockets.push(ws.url()));
  await page.click('#leak');
  await page.waitForFunction(() => {
    const blocked = document.querySelectorAll('#marks [data-state=blocked]').length;
    return blocked > 0 && blocked < 9 && document.querySelectorAll('#marks [data-state=trying]').length === 1;
  }, null, { timeout: 10_000 });
  await page.waitForFunction(() => document.getElementById('log').textContent.trim().endsWith('done'), null, { timeout: 20_000 });
  const lines = (await page.textContent('#log')).split('\n').filter((l) => l.includes(': '));
  assert.equal(lines.length, 9);
  assert.ok(lines.every((l) => l.endsWith(': blocked')), lines.join('\n'));
  assert.equal(await page.locator('#marks [data-state=blocked]').count(), 9);
  assert.equal(await page.textContent('#leak-note'), '9 of 9 blocked on this page, just now');
  assert.equal(await page.textContent('#direct'), 'direct route: 9 tried, 9 blocked');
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
  assert.match(await page.textContent('#banner'), /^DEMO: a recording of a real session made 24 December 2026/);
  assert.ok(await page.isVisible('#banner'));
  assert.match(await page.textContent('#state'), /^Recording at 10x speed/);
  assert.equal(await page.textContent('#log'), recorded.log.join('\n'));
  await page.waitForSelector('#result', { state: 'visible', timeout: 20_000 });
  assert.match(await page.textContent('#state'), new RegExp(`^Recording: the server saw ${recorded.report.sourceIp.mixnet.replaceAll('.', '\\.')}, not the sender's own address`));
  assert.match(await page.textContent('#result-from'), /^Recording of 24 December 2026/);
  assert.equal(await page.textContent('#leak-note'), '9 of 9 blocked in the recording');
  assert.match(await page.textContent('#wallet'), /In the recording: wallet 0x72E8\.\.\.5337/);
  assert.notEqual(await page.textContent('#address'), recorded.receipt.body.wallet);
  await page.click('#verify');
  await page.waitForFunction(() => document.getElementById('verify-result').textContent.startsWith('Valid'));
  assert.deepEqual(outside, []);
});

test('the page fits a phone, and a finished session fits four screens', async () => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `width ${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  assert.ok(height <= 4 * 844, `${height} px`);
});

test('the open report breaks no word, on a phone or a wide screen', async () => {
  await page.evaluate(() => { for (const fold of document.querySelectorAll('.fold')) fold.open = true; });
  for (const width of [390, 780, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const broken = await page.evaluate(() => {
      const found = [];
      const walker = document.createTreeWalker(document.getElementById('report'), NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const { 0: text, index } of node.data.matchAll(/[A-Za-z]+/g)) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + text.length);
          if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) found.push(text);
        }
      }
      return found;
    });
    assert.deepEqual(broken, [], `width ${width}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `width ${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
});

test('text has enough contrast in light and dark', async () => {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const low = await page.evaluate(() => {
      const rgb = (value) => value.match(/[\d.]+/g).map(Number);
      const light = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const behind = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0) return c; } return [255, 255, 255]; };
      const found = [];
      for (const el of document.querySelectorAll('main *')) {
        if (!el.offsetParent || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
        const [a, b] = [light(rgb(getComputedStyle(el).color)), light(behind(el))];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5) found.push(`${el.tagName} ${el.textContent.slice(0, 30)} ${ratio.toFixed(2)}`);
      }
      return found;
    });
    assert.deepEqual(low, [], colorScheme);
  }
});

test('with reduced motion the recording is shown at once and nothing is animated', async () => {
  await page.reload();
  await page.focus('#demo');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#result', { state: 'visible', timeout: 1000 });
  assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.packet')).display), 'none');
  assert.deepEqual(outside, []);
});
