import { log as guardLog, violations, runProbes } from './leakguard.js';
import { getAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createWallet } from '../src/core/wallet.js';
import { runSession } from '../src/core/session.js';
import { buildReport, sectionsHtml } from '../src/core/report.js';
import { verifyReceipt } from '../src/core/receipt.js';
import recorded from './recorded.json';

const $ = (id) => document.getElementById(id);
const say = (line) => {
  $('log').textContent += `${line}\n`;
  $('log').scrollTop = $('log').scrollHeight;
};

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

const environment = () => `Browser, ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 140)}`;

async function connect() {
  if (tunnel) return tunnel;
  $('state').textContent = 'connecting to the mixnet...';
  const { setupMixTunnel, mixFetch } = await import('@nymproject/mix-fetch');
  const started = performance.now();
  await setupMixTunnel();
  tunnel = { fetch: mixFetch, setupMs: Math.round(performance.now() - started) };
  $('state').textContent = `mixnet ready in ${tunnel.setupMs} ms`;
  say($('state').textContent);
  return tunnel;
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

function show({ report, receipt }) {
  const { markdown, html, ...data } = report;
  artefacts = { 'report.html': html, 'report.json': JSON.stringify(data, null, 2), 'receipt.json': JSON.stringify(receipt, null, 2) };
  $('report').innerHTML = sectionsHtml(report);
  $('result').hidden = false;
  $('verify-input').value = artefacts['receipt.json'];
}

async function session() {
  $('run').disabled = true;
  $('log').textContent = '';
  let recipient;
  try {
    recipient = $('to').value.trim() ? getAddress($('to').value.trim()) : undefined;
  } catch {
    say('that is not a valid address; nothing was sent');
    $('run').disabled = false;
    return;
  }
  try {
    const { fetch, setupMs } = await connect();
    const flows = [];
    const wallet = createWallet({ fetchFn: fetch, account, record: (f) => flows.push(f) });
    const { receipt, steps } = await runSession({ wallet, account, fetchFn: fetch, flows, environment: environment(), log: say, recipient });
    say('trying to leak on purpose...');
    const probes = await runProbes();
    probes.forEach((p) => say(`${p.probe}: ${p.result}`));
    const report = buildReport({
      environment: environment(),
      generatedAt: new Date().toISOString(),
      setupMs,
      mixIp: receipt.body.session.mixIp,
      direct: baseline(),
      mixed: flows,
      connections: connections(),
      probes,
      watcher: 'page guard over the request APIs, plus the browser content security policy',
      limits: 'the Nym worker is covered by the policy only; the policy must allow any wss: host because gateway names are picked at run time; page navigation is not restricted by the policy',
      steps,
    });
    show({ report, receipt });
    say(`receipt signed. Verdict: ${report.pass ? 'PASS' : 'FAIL'}`);
  } catch (error) {
    say(`session failed: ${error.message}`);
    $('state').textContent = 'failed; reload the page to try again';
  } finally {
    $('run').disabled = false;
  }
}

$('run').onclick = session;

$('leak').onclick = async () => {
  $('log').textContent = 'trying to leak on purpose...\n';
  for (const p of await runProbes()) say(`${p.probe}: ${p.result}`);
  say('done');
};

$('demo').disabled = !recorded;
$('demo').onclick = () => {
  $('banner').hidden = false;
  $('banner').textContent = `DEMO: a recording of a real session made ${recorded.report.generatedAt}. Nothing is being sent now.`;
  $('log').textContent = recorded.log.join('\n');
  show({ report: recorded.report, receipt: recorded.receipt });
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
    const { ok, problems } = await verifyReceipt(JSON.parse($('verify-input').value));
    $('verify-result').textContent = ok ? 'Valid: the signature and the anchored digest match.' : `Invalid: ${problems.join('; ')}`;
  } catch (error) {
    $('verify-result').textContent = `Invalid: ${error.message}`;
  }
};
