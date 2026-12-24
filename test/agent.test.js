import { test } from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { createAgent } from '../src/agent.js';
import { events, installGuard, setPhase } from '../src/guard.js';
import { buildReport } from '../src/report.js';

installGuard();
setPhase('sealed');
const account = privateKeyToAccount(generatePrivateKey());
const rpcUrl = 'https://bsc-testnet-rpc.publicnode.com';

test('all RPC traffic goes through the injected transport', async () => {
  const seen = [];
  const answers = { eth_chainId: '0x61', eth_blockNumber: '0x1', eth_gasPrice: '0x1', eth_getBalance: '0x0', eth_getTransactionCount: '0x0' };
  const fetchFn = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    seen.push(method);
    return new Response(JSON.stringify({ jsonrpc: '2.0', id, result: answers[method] }), { headers: { 'content-type': 'application/json' } });
  };
  await createAgent({ rpcUrl, fetchFn, account }).status();
  assert.deepEqual(seen, Object.keys(answers));
  assert.equal(events().length, 0);
});

test('an agent wired to plain fetch is caught, not silently sent', async () => {
  await assert.rejects(createAgent({ rpcUrl, fetchFn: fetch, account }).status());
  assert.ok(events().some((e) => e.verdict === 'blocked'));
});

test('the report fails on an unexplained clearnet connection', () => {
  const base = { setupMs: 1, ip: { mix: '1.1.1.1', direct: '2.2.2.2' }, mixed: [], direct: [], transport: ['gateway'], probe: 'blocked', send: '-', observed: [] };
  const clean = buildReport({ ...base, guardEvents: [{ host: 'gateway', port: 9001, phase: 'sealed', verdict: 'transport' }] });
  assert.equal(clean.pass, true);
  const leak = buildReport({ ...base, guardEvents: [], observed: [{ host: 'leak.example', port: 443, phase: 'sealed' }] });
  assert.equal(leak.pass, false);
});
