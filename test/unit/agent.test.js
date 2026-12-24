import { test } from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { createWallet, BSC_RPC } from '../../src/core/wallet.js';
import { events, installGuard, setPhase } from '../../src/node/guard.js';

installGuard();
setPhase('sealed');
const account = privateKeyToAccount(generatePrivateKey());

const word = (hex) => `0x${hex.padStart(64, '0')}`;
const symbol = `0x${'20'.padStart(64, '0')}${'4'.padStart(64, '0')}${Buffer.from('WBNB').toString('hex').padEnd(64, '0')}`;
const answer = ({ method, params }) => ({
  eth_chainId: '0x61', eth_blockNumber: '0x1', eth_getBalance: '0x0', eth_getTransactionCount: '0x0',
  eth_call: method === 'eth_call' && params[0].data.startsWith('0x95d89b41') ? symbol : word('0'),
})[method];

test('all RPC traffic goes through the injected transport', async () => {
  const seen = [];
  const flows = [];
  const fetchFn = async (_url, init) => {
    const request = JSON.parse(init.body);
    seen.push(request.method);
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: answer(request) }), { headers: { 'content-type': 'application/json' } });
  };
  const status = await createWallet({ fetchFn, account, record: (f) => flows.push(f) }).status();
  assert.equal(status.token, 'WBNB');
  assert.equal(status.funded, false);
  assert.equal(flows.length, seen.length);
  assert.ok(flows.every((f) => f.url === BSC_RPC && f.ok));
  assert.equal(events().length, 0);
});

test('a wallet wired to plain fetch is caught, not silently sent', async () => {
  await assert.rejects(createWallet({ fetchFn: fetch, account }).status());
  assert.ok(events().some((e) => e.verdict === 'blocked'));
});

test('a node on the wrong chain is refused', async () => {
  const fetchFn = async (_url, init) => new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: '0x38' }), { headers: { 'content-type': 'application/json' } });
  await assert.rejects(createWallet({ fetchFn, account }).status(), /refusing to use chain 56/);
});
