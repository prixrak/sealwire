// Draws what the page is doing: the route picture, the nine attempts, the wallet lines.
import { escape, noTransfers, outcome } from '../src/core/report.js';

const $ = (id) => document.getElementById(id);
const route = $('path');
route.pauseAnimations();

let ticking;

// phase: idle | connecting | sending | probing | done | failed. The timer counts the wait
// behind the current text; it is hidden from screen readers, which hear the text only.
export function state(phase, text, { timer = true } = {}) {
  const waiting = phase === 'connecting' || phase === 'sending';
  route.dataset.phase = phase;
  if (phase === 'sending') route.unpauseAnimations();
  else route.pauseAnimations();
  if ($('state').textContent === text && waiting) return;
  $('state').textContent = text;
  clearInterval(ticking);
  $('timer').textContent = '';
  if (!waiting || !timer) return;
  const since = performance.now();
  const tick = () => { $('timer').textContent = `${Math.round((performance.now() - since) / 1000)} s`; };
  tick();
  ticking = setInterval(tick, 1000);
}

// How far requests got: through the tunnel, and back from a BNB node.
export function reached({ tunnel = false, answer = false }) {
  route.toggleAttribute('data-tunnel', tunnel);
  route.toggleAttribute('data-answer', answer);
}

export function attempts(results, { running = false, from = '' } = {}) {
  let next = running;
  for (const mark of $('marks').children) {
    const done = results.find((r) => r.probe === mark.dataset.probe);
    const trying = !done && next;
    if (trying) next = false;
    mark.dataset.state = done ? (done.result === 'blocked' ? 'blocked' : 'leaked') : trying ? 'trying' : 'waiting';
    mark.querySelector('.word').textContent = done ? done.result : trying ? 'trying' : 'not tried';
  }
  const blocked = results.filter((r) => r.result === 'blocked').length;
  const open = blocked < results.length;
  $('direct').textContent = !results.length ? 'direct route: blocked'
    : open ? `direct route: OPEN, ${results.length - blocked} got out` : `direct route: ${results.length} tried, ${blocked} blocked`;
  $('direct').parentNode.classList.toggle('open', open);
  $('leak-note').textContent = running || !results.length ? '' : `${blocked} of ${results.length} blocked${from}`;
}

const TRANSFERS = {
  'wrap tBNB into WBNB (contract call)': 'Wrap test BNB into WBNB',
  'send WBNB (BEP-20 transfer)': 'Send WBNB',
  'send tBNB (transfer)': 'Send test BNB',
  'anchor the session digest on BSC testnet': 'Write the session fingerprint on chain',
};

// steps: as in the report, plus { pending: true } for the one under way.
export function wallet(steps, { recordedFor } = {}) {
  const find = (name) => steps.find((s) => s.name === name);
  const bsc = find('BSC testnet status');
  const opbnb = find('opBNB testnet status');
  const lines = [];
  if (!bsc) lines.push('Balance: not read yet. A session reads it through the mixnet.');
  else if (bsc.pending) lines.push('Balance: reading it through the mixnet.');
  else if (bsc.error) lines.push('Balance: no answer.');
  else lines.push(`Balance at the start: ${bsc.result.tbnb} tBNB and ${bsc.result.tokenBalance} WBNB${opbnb?.result ? `; on opBNB testnet ${opbnb.result.tbnb} tBNB` : ''}.`);
  const note = noTransfers(steps);
  if (note) lines.push(note);
  if (note && !recordedFor && bsc?.result) lines.push('To see the transfers, copy the address, ask @bnbchain_official_bot on Telegram for test BNB, then run a session again.');
  const transfers = steps.filter((s) => TRANSFERS[s.name] && !s.skipped);
  $('wallet').innerHTML = `${recordedFor ? `<p class="tag">In the recording: wallet <code>${escape(`${recordedFor.slice(0, 6)}...${recordedFor.slice(-4)}`)}</code></p>` : ''}${
    lines.map((l) => `<p>${escape(l)}</p>`).join('')}${
    transfers.length ? `<ul class="txs">${transfers.map((s) => `<li><b>${TRANSFERS[s.name]}:</b> <span${s.error || s.result?.status === 'reverted' ? ' class="bad"' : ''}>${escape(s.pending ? 'sending and waiting for a block' : outcome(s))}</span>${s.result?.hash ? `<code>${escape(s.result.hash)}</code>` : ''}</li>`).join('')}</ul>` : ''}`;
}
