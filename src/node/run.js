// Command line version: one wallet session through the mixnet, then receipt.json,
// report.json, report.md and report.html. A direct baseline runs last, labelled.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { BSC_RPC, createWallet } from '../core/wallet.js';
import { echoIp, runSession } from '../core/session.js';
import { buildReport } from '../core/report.js';
import { events, observed, setPhase, transportHosts } from './guard.js';
import { openTunnel } from './tunnel.js';

const KEY_FILE = new URL('../../.throwaway-key', import.meta.url);
const out = (name, text) => writeFileSync(new URL(`../../${name}`, import.meta.url), text);
const ZERO = '0x0000000000000000000000000000000000000000';

// Testnet-only throwaway key. It must never hold real funds.
if (!existsSync(KEY_FILE)) writeFileSync(KEY_FILE, generatePrivateKey(), { mode: 0o600 });
const account = privateKeyToAccount(readFileSync(KEY_FILE, 'utf8').trim());

console.log(`testnet address: ${account.address}`);
const tunnel = await openTunnel();
console.log(`tunnel ready in ${tunnel.setupMs} ms`);

const flows = [];
const bscRpc = process.env.BSC_RPC ?? BSC_RPC;
const wallet = createWallet({ fetchFn: tunnel.fetch, account, bscRpc, record: (f) => flows.push(f) });
const environment = `Node ${process.versions.node}, ${process.platform}`;
const { receipt, steps } = await runSession({ wallet, account, fetchFn: tunnel.fetch, flows, environment, log: (line) => console.log(line) });

// Bypass probes: now that the process is sealed, every direct route must be refused.
const probes = [];
const probe = async (name, run) => {
  let result = 'NOT BLOCKED';
  try {
    await run();
  } catch (error) {
    if (/clearnet egress blocked/.test(`${error.message} ${error.cause?.message}`)) result = 'blocked';
  }
  probes.push({ probe: name, result });
  console.log(`bypass probe, ${name}: ${result}`);
};
await probe('plain fetch to the echo service', () => fetch('https://api.ipify.org'));
await probe('plain fetch to the RPC', () => fetch(bscRpc, { method: 'POST' }));
await probe('local DNS lookup', async () => (await import('node:dns')).promises.lookup('example.com'));

// Direct baseline for the comparison. It asks about the zero address, never the wallet's.
const direct = { flows: [], measuredAt: new Date().toISOString() };
setPhase('baseline');
const record = (f) => direct.flows.push(f);
direct.ip = await echoIp(fetch, record);
const decoy = createWallet({ fetchFn: fetch, account: { address: ZERO }, bscRpc, record });
for (let round = 0; round < 3; round += 1) {
  await decoy.status().catch((error) => console.log(`baseline: ${error.shortMessage ?? error.message}`));
  await decoy.opbnbStatus().catch((error) => console.log(`baseline: ${error.shortMessage ?? error.message}`));
}
setPhase('sealed');

const transport = transportHosts();
const seen = new Map();
for (const e of [...events(), ...observed()]) {
  const key = `${e.host}|${e.phase}`;
  if (e.port || !seen.has(key)) seen.set(key, e);
}
const connections = [...seen.values()].map((e) => {
  const blocked = events().some((x) => x.host === e.host && x.phase === e.phase && x.verdict === 'blocked');
  const why = blocked ? 'refused by the guard, nothing sent'
    : transport.includes(e.host) ? 'the Nym tunnel itself (nym-api, entry gateway, or their DNS)'
      : e.phase === 'baseline' ? 'deliberate direct baseline for this report' : null;
  return { target: e.port ? `${e.host}:${e.port}` : e.host, when: e.phase, why };
});

const report = buildReport({
  environment,
  generatedAt: new Date().toISOString(),
  setupMs: tunnel.setupMs,
  mixIp: receipt.body.session.mixIp,
  direct: direct,
  mixed: flows,
  connections,
  probes,
  watcher: 'in-process default-deny guard (TCP, TLS, DNS, UDP, child processes) and an independent net.client.socket observer',
  limits: 'one Node process; native addons and worker threads are outside it; a firewall rule on the host is the stronger control',
  steps,
});
const { markdown, html, ...data } = report;
out('receipt.json', JSON.stringify(receipt, null, 2));
out('report.json', JSON.stringify(data, null, 2));
out('report.md', markdown);
out('report.html', html);
console.log(markdown);
process.exit(report.pass && report.sourceIp.different ? 0 : 1);
