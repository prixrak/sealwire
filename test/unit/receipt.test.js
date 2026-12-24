import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { canonical, digest, signReceipt, verifyReceipt } from '../../src/core/receipt.js';
import { buildReport } from '../../src/core/report.js';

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

test('HTML output escapes what it shows', () => {
  const report = buildReport({ ...base, environment: '<script>x</script>' });
  assert.ok(!report.html.includes('<script>x'));
});
