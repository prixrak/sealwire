// Runs the agent through the mixnet, then writes report.md and report.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createAgent } from './agent.js';
import { events, observed, setPhase, transportHosts } from './guard.js';
import { buildReport } from './report.js';
import { openTunnel } from './tunnel.js';

const RPC_URLS = (process.env.RPC_URLS ?? 'https://bsc-testnet-rpc.publicnode.com,https://data-seed-prebsc-1-s1.bnbchain.org:8545').split(',');
const ECHO = 'https://api.ipify.org';
const KEY_FILE = new URL('../.throwaway-key', import.meta.url);

// Testnet-only throwaway key. It must never hold real funds.
if (!existsSync(KEY_FILE)) writeFileSync(KEY_FILE, generatePrivateKey(), { mode: 0o600 });
const account = privateKeyToAccount(readFileSync(KEY_FILE, 'utf8').trim());

const timeout = () => AbortSignal.timeout(60_000);
const short = (error) => String(error.details ?? error.shortMessage ?? error.message).split('\n')[0].slice(0, 160);

console.log(`testnet address: ${account.address}`);
const tunnel = await openTunnel();
console.log(`tunnel ready in ${tunnel.setupMs} ms`);

const mixed = [];
const timedEcho = async (fetchFn, list) => {
  const started = performance.now();
  const ip = (await (await fetchFn(ECHO, { signal: timeout() })).text()).trim();
  list.push({ url: ECHO, method: 'GET', ok: true, ms: Math.round(performance.now() - started) });
  return ip;
};
const ip = { mix: await timedEcho(tunnel.fetch, mixed) };
console.log(`echo via mixnet: ${ip.mix}`);

let send = 'not attempted';
let working;
for (const rpcUrl of RPC_URLS) {
  const agent = createAgent({ rpcUrl, fetchFn: tunnel.fetch, account, record: (f) => mixed.push(f) });
  try {
    for (let round = 0; round < 3; round += 1) console.log(`mixnet ${rpcUrl}: ${agent.format(await agent.status())}`);
    working ??= { rpcUrl, agent };
  } catch (error) {
    console.log(`mixnet ${rpcUrl} FAILED: ${short(error)}`);
  }
}
if (working) {
  try {
    const result = await working.agent.selfSend();
    send = `${result.status} ${result.hash} in block ${result.block}`;
  } catch (error) {
    send = `not confirmed (${error.name}): ${short(error)}`;
  }
  console.log(`send: ${send}`);
}

// The bypass probe: a plain fetch must be stopped now that the process is sealed.
let probe = 'NOT BLOCKED';
try {
  await fetch(ECHO);
} catch (error) {
  if (/clearnet egress blocked/.test(`${error.message} ${error.cause?.message}`)) probe = 'blocked';
}
console.log(`bypass probe: ${probe}`);

const direct = [];
setPhase('baseline');
ip.direct = await timedEcho(fetch, direct);
if (working) {
  const agent = createAgent({ rpcUrl: working.rpcUrl, fetchFn: fetch, account, record: (f) => direct.push(f) });
  for (let round = 0; round < 3; round += 1) await agent.status();
}
setPhase('sealed');

const report = buildReport({ setupMs: tunnel.setupMs, ip, mixed, direct, guardEvents: events(), observed: observed(), transport: transportHosts(), probe, send });
writeFileSync(new URL('../report.md', import.meta.url), report.markdown);
writeFileSync(new URL('../report.json', import.meta.url), JSON.stringify(report, null, 2));
console.log(report.markdown);
process.exit(report.pass && probe === 'blocked' && working ? 0 : 1);
