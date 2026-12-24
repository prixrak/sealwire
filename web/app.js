import { log as guardLog, violations, runProbes } from './leakguard.js';
import { getAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { BSC_RPC, OPBNB_RPC, createWallet } from '../src/core/wallet.js';
import { ECHO, runSession } from '../src/core/session.js';
import { buildReport, sectionsHtml, verdict } from '../src/core/report.js';
import { verifyReceipt } from '../src/core/receipt.js';
import * as view from './view.js';
import recorded from './recorded.json';

const $ = (id) => document.getElementById(id);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (line) => { $('log').textContent += `${line}\n`; };

// Testnet-only key, kept in this browser. It must never hold real funds.
const KEY = 'sealwire.testkey';
const loadAccount = () => {
  let key = localStorage.getItem(KEY);
  if (!key) localStorage.setItem(KEY, (key = generatePrivateKey()));
  return privateKeyToAccount(key);
};
const account = loadAccount();
let tunnel = null;
let artefacts = {};

$('address').textContent = account.address;
$('copy').onclick = () => navigator.clipboard.writeText(account.address).then(() => { $('copy').textContent = 'Copied'; });
view.wallet([]);

const environment = () => `Browser, ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 140)}`;

// One thing at a time: a recording never mixes with a live run.
function busy(on) {
  for (const id of ['run', 'demo', 'leak']) $(id).disabled = on;
}

function clear() {
  for (const id of ['banner', 'result', 'result-from', 'see', 'compare']) $(id).hidden = true;
  $('log').textContent = '';
  view.attempts([]);
  view.wallet([]);
  view.reached({ tunnel: Boolean(tunnel) });
}

async function connect() {
  if (tunnel) return;
  view.state('connecting', 'Connecting to the mixnet. This takes about 8 s.');
  const { setupMixTunnel, mixFetch } = await import('@nymproject/mix-fetch');
  const started = performance.now();
  await setupMixTunnel();
  tunnel = { fetch: mixFetch, setupMs: Math.round(performance.now() - started) };
  view.reached({ tunnel: true });
  say(`mixnet ready in ${tunnel.setupMs} ms`);
}

const READING = {
  [new URL(ECHO).host]: 'Asking an echo service which address it sees.',
  [new URL(BSC_RPC).host]: 'Reading the balance on BSC testnet.',
  [new URL(OPBNB_RPC).host]: 'Reading opBNB testnet.',
};
const isEcho = (url) => new URL(url).host === new URL(ECHO).host;

// The wallet's transport: mix-fetch, with the picture following each request.
let doing = null;
const answered = new Set();
async function throughMixnet(input, init) {
  const { host } = new URL(input);
  const wait = answered.has(host) ? '' : ' The first request to a server takes about 9 to 18 s.';
  view.state('sending', `${doing ?? READING[host]}${wait}`);
  const response = await tunnel.fetch(input, init);
  answered.add(host);
  if (response.ok && !isEcho(input)) view.reached({ tunnel: true, answer: true });
  return response;
}

const STEPS = {
  status: ['BSC testnet status', null],
  opbnbStatus: ['opBNB testnet status', null],
  wrap: ['wrap tBNB into WBNB (contract call)', 'Wrapping test BNB into WBNB, then waiting for a block.'],
  transferToken: ['send WBNB (BEP-20 transfer)', 'Sending WBNB, then waiting for a block.'],
  transferBnb: ['send tBNB (transfer)', 'Sending test BNB, then waiting for a block.'],
  anchor: ['anchor the session digest on BSC testnet', 'Writing the session fingerprint on chain.'],
};

// The same wallet, with its lines on the page following each step.
function watched(wallet) {
  const steps = [];
  const copy = { ...wallet };
  for (const [method, [name, text]] of Object.entries(STEPS)) {
    copy[method] = async (...args) => {
      const step = { name, pending: true };
      steps.push(step);
      doing = text;
      view.wallet(steps);
      try {
        return (step.result = await wallet[method](...args));
      } catch (error) {
        step.error = error.shortMessage ?? error.message;
        throw error;
      } finally {
        step.pending = false;
        doing = null;
        view.wallet(steps);
      }
    };
  }
  return copy;
}

// The attempts are real and made one after another; the short pause makes them readable.
async function tryToLeak() {
  const done = [];
  view.attempts(done, { running: true });
  say('trying to leak on purpose...');
  await runProbes((p) => {
    say(`${p.probe}: ${p.result}`);
    done.push(p);
    view.attempts(done, { running: done.length < $('marks').children.length });
    return pause(180);
  });
  view.attempts(done, { from: ' on this page, just now' });
  return done;
}

// What this page can vouch for itself. The Nym worker's sockets are not visible to page
// code, so they are listed as declared; the browser test in the repository observes them.
function connections() {
  const rows = [
    { target: location.origin, when: 'page load', why: "this page's own files" },
    { target: 'validator.nymtech.net:443', when: 'tunnel setup (declared)', why: 'Nym network topology' },
    { target: 'entry gateway (wss)', when: 'while connected (declared)', why: 'first hop of the mixnet' },
  ];
  const own = new Set([location.origin, 'https://validator.nymtech.net']);
  for (const entry of performance.getEntriesByType('resource')) {
    const url = new URL(entry.name, location.href);
    if (/^https?:$/.test(url.protocol) && !own.has(url.origin) && !violations.some((v) => url.href.startsWith(v.target))) {
      rows.push({ target: url.origin, when: 'seen by the page', why: null });
    }
  }
  for (const target of new Set([...guardLog.map((l) => `${l.api} ${l.target}`), ...violations.map((v) => `${v.directive} ${v.target}`)])) {
    rows.push({ target, when: 'refused', why: 'blocked, nothing sent' });
  }
  return rows;
}

function baseline() {
  try {
    return JSON.parse(localStorage.getItem('sealwire.baseline'));
  } catch {
    return null;
  }
}

function show({ report, receipt, own }) {
  const { markdown, html, ...data } = report;
  artefacts = { 'report.html': html, 'report.json': JSON.stringify(data, null, 2), 'receipt.json': JSON.stringify(receipt, null, 2) };
  $('report').innerHTML = sectionsHtml(report, { own, level: 3 });
  $('result').hidden = false;
  $('see').hidden = false;
  $('verify-input').value = artefacts['receipt.json'];
  $('verify-result').textContent = '';
}

function readRecipient() {
  const typed = $('to').value.trim();
  try {
    const recipient = typed ? getAddress(typed) : undefined;
    $('to-error').textContent = '';
    $('to').removeAttribute('aria-invalid');
    return { recipient };
  } catch {
    $('recipient').open = true;
    $('to-error').textContent = 'That is not a valid address. Nothing was sent.';
    $('to').setAttribute('aria-invalid', 'true');
    $('to').focus();
    return null;
  }
}

async function session() {
  const target = readRecipient();
  if (!target) return;
  const started = performance.now();
  busy(true);
  clear();
  document.querySelector('figure').scrollIntoView({ block: 'nearest' });
  try {
    await connect();
    const flows = [];
    const wallet = watched(createWallet({ fetchFn: throughMixnet, account, record: (f) => flows.push(f) }));
    const { receipt, steps } = await runSession({ wallet, account, fetchFn: throughMixnet, flows, environment: environment(), log: say, recipient: target.recipient });
    view.wallet(steps);
    view.state('probing', 'Trying to leak on purpose.');
    const probes = await tryToLeak();
    const report = buildReport({
      environment: environment(),
      generatedAt: new Date().toISOString(),
      setupMs: tunnel.setupMs,
      mixIp: receipt.body.session.mixIp,
      direct: baseline(),
      mixed: flows,
      connections: connections(),
      probes,
      watcher: 'page guard over the request APIs, plus the browser content security policy',
      limits: 'the Nym worker is covered by the policy only; the policy must allow any wss: host because gateway names are picked at run time; page navigation is not restricted by the policy',
      steps,
    });
    show({ report, receipt, own: 'your address' });
    $('compare').hidden = report.sourceIp.different !== null;
    say(`receipt signed. Verdict: ${report.pass ? 'PASS' : 'FAIL'}`);
    const failed = steps.filter((s) => !s.ok && !s.skipped);
    const noNode = steps.filter((s) => /testnet status$/.test(s.name)).every((s) => s.error);
    const ending = `${failed.length ? `Finished, but this failed: ${failed.map((s) => s.name).join('; ')}.` : `Done in ${Math.round((performance.now() - started) / 1000)} s.`} ${verdict(report, 'your address').title}.`;
    view.state(noNode || !report.pass ? 'failed' : 'done', ending);
  } catch (error) {
    say(`session failed: ${error.message}`);
    view.state('failed', tunnel ? `Failed: ${error.message}. Run a session to try again.` : `Could not connect to the mixnet: ${error.message}. Reload the page to try again.`);
  } finally {
    busy(false);
  }
}

$('run').onclick = session;

$('leak').onclick = async () => {
  busy(true);
  $('log').textContent = '';
  await tryToLeak();
  say('done');
  busy(false);
};

const SPEED = 10;
$('demo').disabled = !recorded;
$('demo').onclick = async () => {
  const { report, receipt, log } = recorded;
  const made = `${new Date(report.generatedAt).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'long', timeStyle: 'short' })} UTC`;
  busy(true);
  clear();
  $('banner').hidden = false;
  $('banner').textContent = `DEMO: a recording of a real session made ${made}. Nothing is being sent now.`;
  $('result-from').hidden = false;
  $('result-from').textContent = `Recording of ${made.split(' at ')[0]}, not live.`;
  $('log').textContent = log.join('\n');
  document.querySelector('figure').scrollIntoView({ block: 'nearest' });
  const { probes } = report.bypass;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const played = (phase, text, ms) => view.state(phase, `Recording at ${SPEED}x speed. ${text} It took ${(ms / 1000).toFixed(1)} s.`, { timer: false });
    view.reached({});
    played('connecting', 'Connecting to the mixnet.', report.tunnelSetupMs);
    await pause(report.tunnelSetupMs / SPEED);
    view.reached({ tunnel: true });
    let host = '';
    for (const flow of receipt.body.session.flows) {
      const next = new URL(flow.url).host;
      if (next !== host) played('sending', READING[next].replace(/\.$/, ', first request.'), flow.ms);
      host = next;
      await pause(flow.ms / SPEED);
      if (flow.ok && !isEcho(flow.url)) view.reached({ tunnel: true, answer: true });
    }
    view.state('probing', 'Recording. Trying to leak on purpose.');
    for (let n = 0; n < probes.length; n += 1) {
      view.attempts(probes.slice(0, n), { running: true });
      await pause(120);
    }
  }
  view.reached({ tunnel: true, answer: true });
  view.attempts(probes, { from: ' in the recording' });
  view.wallet(report.steps, { recordedFor: receipt.body.wallet });
  show({ report, receipt });
  view.state('done', `Recording: ${verdict(report).title.replace(/^The/, 'the')}.`);
  busy(false);
};

for (const name of ['report.html', 'report.json', 'receipt.json']) {
  $(`save-${name.replace('.', '-')}`).onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([artefacts[name]]));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  };
}

$('verify').onclick = async () => {
  try {
    const receipt = JSON.parse($('verify-input').value);
    const { ok, problems } = await verifyReceipt(receipt);
    $('verify-result').textContent = !ok ? `Invalid: ${problems.join('; ')}`
      : receipt.body.anchor ? 'Valid: the signature and the anchored digest match.' : 'Valid: the signature matches. No digest was written on chain in this session.';
  } catch (error) {
    $('verify-result').textContent = `Invalid: ${error.message}`;
  }
};
