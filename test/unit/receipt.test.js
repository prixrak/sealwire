import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { canonical, digest, signReceipt, verifyReceipt } from '../../src/core/receipt.js';
import { buildReport, verdict } from '../../src/core/report.js';

const account = privateKeyToAccount(generatePrivateKey());
const session = { startedAt: 'now', flows: [{ method: 'eth_chainId', url: 'https://rpc.example', ok: true, ms: 5 }] };

test('key order does not change the digest', () => {
  assert.equal(canonical({ b: 1, a: [2, { d: 3, c: 4 }] }), '{"a":[2,{"c":4,"d":3}],"b":1}');
  assert.equal(digest({ a: 1, b: 2 }), digest({ b: 2, a: 1 }));
});

test('a signed receipt verifies, and any edit breaks it', async () => {
  const receipt = await signReceipt({ wallet: account.address, session, anchor: { digest: digest(session) } }, account);
  assert.deepEqual(await verifyReceipt(JSON.parse(JSON.stringify(receipt))), { ok: true, problems: [] });
  const edited = JSON.parse(JSON.stringify(receipt));
  edited.body.session.flows[0].url = 'https://other.example';
  assert.equal((await verifyReceipt(edited)).ok, false);
  assert.equal((await verifyReceipt({ nonsense: 1 })).ok, false);
});

const base = {
  environment: 'test', generatedAt: 'now', setupMs: 1, mixIp: '1.1.1.1', watcher: 'w', limits: 'l',
  direct: { ip: '20.1.2.3', flows: [{ method: 'eth_chainId', url: 'https://rpc.example', ok: true, ms: 3 }] },
  mixed: session.flows, probes: [{ probe: 'fetch', result: 'blocked' }],
  connections: [{ target: 'gateway:9001', when: 'setup', why: 'the tunnel' }],
};

test('the report compares latency and never contains the direct address', () => {
  const report = buildReport(base);
  assert.equal(report.pass, true);
  assert.deepEqual([report.latency[0].mixnetMs, report.latency[0].directMs], [5, 3]);
  assert.equal(report.sourceIp.different, true);
  for (const text of [report.markdown, report.html, JSON.stringify(report)]) assert.ok(!text.includes('20.1.2.3'));
});

test('the report fails on an unexplained connection or a probe that got out', () => {
  assert.equal(buildReport({ ...base, connections: [{ target: 'leak.example:443', when: 'sealed', why: null }] }).pass, false);
  assert.equal(buildReport({ ...base, probes: [{ probe: 'fetch', result: 'NOT BLOCKED' }] }).pass, false);
});

test('the report fails when the server saw the direct address', () => {
  const report = buildReport({ ...base, direct: { ...base.direct, ip: base.mixIp } });
  assert.equal(report.pass, false);
  assert.match(verdict(report, 'your address').title, /saw your address/);
});

test('the verdict claims a hidden address only when both were measured', () => {
  assert.equal(verdict(buildReport(base), 'your address').title, 'The server saw 1.1.1.1, not your address (20.x.x.x)');
  const alone = verdict(buildReport({ ...base, direct: null }), 'your address');
  assert.equal(alone.title, 'The server saw 1.1.1.1');
  assert.match(alone.text, /not measured/);
  assert.equal(verdict(buildReport({ ...base, mixIp: null })).tone, 'open');
});

test('three numbers: answered, blocked, and repeat requests apart from the first', () => {
  const flow = (method, ms) => ({ method, url: 'https://rpc.example', ok: true, ms });
  const { html } = buildReport({ ...base, mixed: [flow('eth_chainId', 17725), flow('eth_blockNumber', 885), flow('eth_getBalance', 1733)] });
  assert.match(html, /<strong>3 of 3<\/strong> <span>mixnet requests answered/);
  assert.match(html, /<strong>1 of 1<\/strong> <span>direct attempts blocked/);
  assert.match(html, /<strong>0\.9-1\.7 s<\/strong> <span>per request.*first to each server 18 s/);
});

test('an address without test BNB gives one line, not a row per skipped transfer', () => {
  const status = { name: 'BSC testnet status', ok: true, result: { funded: false } };
  const skipped = ['a', 'b', 'c'].map((name) => ({ name, ok: false, skipped: 'no test BNB on this address' }));
  const { html, markdown } = buildReport({ ...base, steps: [status, ...skipped] });
  for (const text of [html, markdown]) {
    assert.equal(text.match(/no transfer was tried/g).length, 1);
    assert.ok(!text.includes('skipped'));
  }
  const unread = buildReport({ ...base, steps: [{ ...status, ok: false, result: undefined, error: 'timeout' }, ...skipped] });
  assert.match(unread.html, /balance could not be read/);
});

test('HTML output escapes what it shows', () => {
  const report = buildReport({ ...base, environment: '<script>x</script>' });
  assert.ok(!report.html.includes('<script>x'));
});
