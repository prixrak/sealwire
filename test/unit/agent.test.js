import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keccak256 } from 'viem';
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

const reply = (init, result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result }), { headers: { 'content-type': 'application/json' } });

test('a lost read is asked again and every try is recorded', async () => {
  const flows = [];
  let calls = 0;
  const fetchFn = async (_url, init) => {
    calls += 1;
    if (calls === 1) throw new Error('operation timed out');
    if (calls === 2) return new Promise(() => {}); // a transport that ignores the abort signal
    return reply(init, answer(JSON.parse(init.body)));
  };
  const status = await createWallet({ fetchFn, account, record: (f) => flows.push(f), requestTimeoutMs: 100 }).status();
  assert.equal(status.token, 'WBNB');
  assert.deepEqual(flows.slice(0, 3).map((f) => [f.method, f.ok]), [['eth_chainId', false], ['eth_chainId', false], ['eth_chainId', true]]);
});

test('a read that never gets an answer fails after three tries', async () => {
  let calls = 0;
  const fetchFn = async () => { calls += 1; throw new Error('operation timed out'); };
  await assert.rejects(createWallet({ fetchFn, account }).status());
  assert.equal(calls, 3);
});

const chain = (sendResult) => {
  const sent = [];
  const fetchFn = async (_url, init) => {
    const { id, method, params } = JSON.parse(init.body);
    if (method === 'eth_sendRawTransaction') { sent.push(params[0]); return sendResult(id); }
    if (method === 'eth_getTransactionReceipt') return reply(init, { transactionHash: params[0], status: '0x1', blockNumber: '0x2', logs: [], type: '0x0', gasUsed: '0x1', cumulativeGasUsed: '0x1', effectiveGasPrice: '0x1', transactionIndex: '0x0', logsBloom: '0x', from: account.address, to: account.address, blockHash: word('1') });
    return reply(init, { eth_chainId: '0x61', eth_getTransactionCount: '0x0', eth_gasPrice: '0x1', eth_estimateGas: '0x5208' }[method]);
  };
  return { sent, fetchFn };
};

test('a transaction whose answer is lost is sent once and settled by its hash', async () => {
  const { sent, fetchFn } = chain(() => { throw new Error('operation timed out'); });
  const result = await createWallet({ fetchFn, account, pollMs: 1 }).transferBnb();
  assert.equal(sent.length, 1);
  assert.equal(result.status, 'success');
  assert.equal(result.hash, keccak256(sent[0]));
});

test('a transaction the node refuses is an error', async () => {
  const { sent, fetchFn } = chain((id) => new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: 'insufficient funds' } }), { headers: { 'content-type': 'application/json' } }));
  await assert.rejects(createWallet({ fetchFn, account, pollMs: 1 }).transferBnb(), /insufficient funds/);
  assert.equal(sent.length, 1);
});
