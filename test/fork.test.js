// Full wallet session against a local fork of BSC testnet (needs `anvil` from Foundry).
// It proves the transactions are correct without test funds; it uses no mixnet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { erc20Abi, createPublicClient, http, parseEther, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { AMOUNT, WBNB, createWallet } from '../src/core/wallet.js';
import { runSession } from '../src/core/session.js';
import { verifyReceipt } from '../src/core/receipt.js';

const ANVIL = process.env.ANVIL ?? 'anvil';
const FORK = process.env.FORK_URL ?? 'https://data-seed-prebsc-1-s1.bnbchain.org:8545';
const nodes = [];
const account = privateKeyToAccount(generatePrivateKey());
const FRIEND = privateKeyToAccount(generatePrivateKey()).address;
const bscRpc = 'http://127.0.0.1:8611';
const opbnbRpc = 'http://127.0.0.1:8612';

const rpc = async (url, method, params = []) => (await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;

async function start(args, url) {
  nodes.push(spawn(ANVIL, args, { stdio: 'ignore' }));
  for (let i = 0; i < 120; i += 1) {
    if (await rpc(url, 'eth_chainId').catch(() => null)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('anvil did not start');
}

before(async () => {
  await start(['--port', '8611', '--fork-url', FORK], bscRpc);
  await start(['--port', '8612', '--chain-id', '5611'], opbnbRpc);
  await rpc(bscRpc, 'anvil_setBalance', [account.address, toHex(parseEther('0.01'))]);
});
after(() => nodes.forEach((n) => n.kill()));

test('funded session: contract call, BEP-20 transfer, transfer, anchor, receipt', { timeout: 180_000 }, async () => {
  const flows = [];
  const wallet = createWallet({ fetchFn: fetch, account, bscRpc, opbnbRpc, pollMs: 200, record: (f) => flows.push(f) });
  const fetchFn = async (url, init) => (String(url).includes('ipify') ? new Response('192.0.2.1') : fetch(url, init));
  const { receipt, steps, anchor } = await runSession({ wallet, account, fetchFn, flows, environment: 'fork test', recipient: FRIEND });
  assert.deepEqual(steps.filter((s) => !s.ok), []);
  assert.equal(anchor.status, 'success');
  assert.deepEqual(await verifyReceipt(receipt), { ok: true, problems: [] });

  const reader = createPublicClient({ transport: http(bscRpc) });
  // The wrapped amount and the tBNB transfer both arrived at the recipient.
  assert.equal(await reader.readContract({ address: WBNB, abi: erc20Abi, functionName: 'balanceOf', args: [FRIEND] }), AMOUNT);
  assert.equal(await reader.getBalance({ address: FRIEND }), AMOUNT);
  assert.equal((await reader.getTransaction({ hash: anchor.hash })).input, anchor.digest);
});
