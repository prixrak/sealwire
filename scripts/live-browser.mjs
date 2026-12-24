// Live run of the page in Chromium: direct baseline, then one session through the mixnet.
// Chromium's own network log is the outside observer: it also sees the Nym worker.
// Writes evidence/browser/{report,receipt,net,session}.json. Needs real network access.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { generatePrivateKey } from 'viem/accounts';

const ORIGIN = 'http://127.0.0.1:8799';
const DIR = 'evidence/browser';
const NETLOG = '.netlog.json';
const KEY_FILE = '.throwaway-key';
mkdirSync(DIR, { recursive: true });
rmSync(NETLOG, { force: true });

// The same testnet-only key as the command line run, so one faucet claim funds both.
let key;
try {
  key = readFileSync(KEY_FILE, 'utf8').trim();
} catch {
  key = generatePrivateKey();
  writeFileSync(KEY_FILE, key, { mode: 0o600 });
}

const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '8799' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

async function visit(path, netlog, run) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: netlog ? [`--log-net-log=${NETLOG}`, '--net-log-capture-mode=Default'] : [],
  });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    await context.addInitScript((value) => localStorage.setItem('sealwire.testkey', value), key);
    const stored = netlog ? readFileSync('.baseline.json', 'utf8') : null;
    if (stored) await context.addInitScript((value) => localStorage.setItem('sealwire.baseline', value), stored);
    const page = await context.newPage();
    page.on('pageerror', (error) => console.log(`page error: ${error.message}`));
    await page.goto(`${ORIGIN}/${path}`);
    await run(page);
  } finally {
    await browser.close();
  }
}

try {
  await visit('baseline.html', false, async (page) => {
    await page.click('#measure');
    await page.waitForFunction(() => /Saved|failed/.test(document.getElementById('out').textContent), null, { timeout: 120_000 });
    console.log(await page.textContent('#out'));
    writeFileSync('.baseline.json', await page.evaluate(() => localStorage.getItem('sealwire.baseline')), { mode: 0o600 });
  });

  await visit('', true, async (page) => {
    await page.click('#run');
    let printed = 0;
    const deadline = Date.now() + 900_000;
    for (;;) {
      const lines = (await page.textContent('#log')).split('\n').filter(Boolean);
      for (; printed < lines.length; printed += 1) console.log(lines[printed]);
      if (lines.some((l) => /^receipt signed|^session failed/.test(l))) break;
      if (Date.now() > deadline) throw new Error('session did not finish in 15 minutes');
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    for (const name of ['report.json', 'receipt.json']) {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click(`#save-${name.replace('.', '-')}`)]);
      await download.saveAs(`${DIR}/${name}`);
    }
    writeFileSync(`${DIR}/session.json`, JSON.stringify({ log: (await page.textContent('#log')).split('\n').filter(Boolean) }, null, 1));
  });
} finally {
  server.kill();
  rmSync('.baseline.json', { force: true });
}

// Every destination Chromium itself resolved or requested during the session.
const text = readFileSync(NETLOG, 'utf8').trim().replace(/,$/, '');
let netlog;
try {
  netlog = JSON.parse(text);
} catch {
  netlog = JSON.parse(`${text}]}`);
}
const requested = new Map();
const resolved = new Map();
const add = (map, name) => map.set(name, (map.get(name) ?? 0) + 1);
for (const event of netlog.events) {
  const params = event.params ?? {};
  if (typeof params.url === 'string' && /^(https?|wss?):/.test(params.url) && event.phase === 1) add(requested, new URL(params.url).origin);
  if (typeof params.host === 'string' && event.phase === 1) add(resolved, params.host);
}
const net = { observer: 'Chromium --log-net-log during the session', requestedOrigins: Object.fromEntries(requested), resolvedHosts: Object.fromEntries(resolved) };
writeFileSync(`${DIR}/net.json`, JSON.stringify(net, null, 1));
rmSync(NETLOG, { force: true });
console.log(`browser network log: ${JSON.stringify(net)}`);
