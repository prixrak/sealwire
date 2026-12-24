// Routing report as data, Markdown and a standalone HTML page.
import { FLOWS } from './flows.js';
import { REPORT_CSS } from './report-style.js';

const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

export const maskIp = (ip) => (!ip ? null : ip.includes(':') ? `${ip.split(':')[0]}:...` : `${ip.split('.')[0]}.x.x.x`);

const flowName = (f) => `${f.method} ${new URL(f.url).host}`;

export function latencyRows(mixed, direct = []) {
  return [...new Set(mixed.map(flowName))].map((name) => {
    const of = (list) => list.filter((f) => flowName(f) === name);
    const ms = (list) => median(of(list).filter((f) => f.ok).map((f) => f.ms));
    return { flow: name, sent: of(mixed).length, ok: of(mixed).filter((f) => f.ok).length, mixnetMs: ms(mixed), directMs: ms(direct), directSamples: of(direct).length };
  });
}

/**
 * connections: what the watcher saw outside the mixnet, as { target, when, why, blocked }.
 * direct: { ip, flows, measuredAt } from a deliberate clearnet run, or null.
 */
export function buildReport({ environment, generatedAt, setupMs, mixIp, direct, mixed, connections, probes, watcher, limits, steps = [] }) {
  const unexplained = connections.filter((c) => !c.why);
  const different = direct?.ip && mixIp ? direct.ip !== mixIp : null;
  const data = {
    generatedAt,
    environment,
    tunnelSetupMs: setupMs,
    sourceIp: { service: 'api.ipify.org', mixnet: mixIp, direct: maskIp(direct?.ip), different, directMeasuredAt: direct?.measuredAt ?? null },
    bypass: { mechanism: watcher, probes, limits },
    latency: latencyRows(mixed, direct?.flows ?? []),
    connections,
    unexplained: unexplained.length,
    steps,
    flows: FLOWS,
    pass: unexplained.length === 0 && probes.length > 0 && probes.every((p) => p.result === 'blocked') && different !== false,
  };
  return { ...data, markdown: toMarkdown(data), html: toHtml(data) };
}

const blockedCount = (r) => r.bypass.probes.filter((p) => p.result === 'blocked').length;

/** What the run showed, in one sentence. `own` names the address that had to stay hidden. */
export function verdict(r, own = "the sender's own address") {
  const { mixnet, direct, different } = r.sourceIp;
  const tried = r.bypass.probes.length;
  if (different === false) return { tone: 'bad', title: `The server saw ${own}`, text: 'FAIL: the address through the mixnet is the same as the direct one.' };
  if (!r.pass) return { tone: 'bad', title: 'This run does not pass', text: `FAIL: ${tried - blockedCount(r)} of ${tried} direct attempts got out, ${r.unexplained} connections outside the mixnet have no explanation.` };
  const pass = 'PASS: every direct attempt was refused, and no connection outside the mixnet is left unexplained.';
  if (!mixnet) return { tone: 'open', title: 'The address check got no answer', text: `${pass} This run does not show which address a server sees.` };
  if (!different) return { tone: 'good', title: `The server saw ${mixnet}`, text: `${pass} The direct address was not measured in this run, so there is nothing to compare with.` };
  return { tone: 'good', title: `The server saw ${mixnet}, not ${own} (${direct})`, text: pass };
}

const seconds = (ms) => (ms < 300 ? (ms / 1000).toFixed(2) : ms < 5000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)));
const range = (values) => {
  const known = values.filter((v) => v !== null);
  if (!known.length) return null;
  const [low, high] = [seconds(Math.min(...known)), seconds(Math.max(...known))];
  return `${low === high ? low : `${low}-${high}`} s`;
};

// Rows are in the order of first use, so the first row of a host holds its first request.
function timing(latency) {
  const hosts = new Set();
  const first = [];
  const repeat = [];
  for (const row of latency) {
    const host = row.flow.split(' ')[1];
    (hosts.has(host) ? repeat : first).push(row);
    hosts.add(host);
  }
  return { first: range(first.map((l) => l.mixnetMs)), repeat: range(repeat.map((l) => l.mixnetMs)), direct: range(repeat.map((l) => l.directMs)) };
}

function numbers(r) {
  const sum = (key) => r.latency.reduce((total, l) => total + l[key], 0);
  const { first, repeat, direct } = timing(r.latency);
  return [
    [`${sum('ok')} of ${sum('sent')}`, 'mixnet requests answered'],
    [`${blockedCount(r)} of ${r.bypass.probes.length}`, 'direct attempts blocked'],
    [repeat ?? '-', `per request (median by type)${first ? `; the first to each server ${first}` : ''}${direct ? `; without the mixnet ${direct}` : ''}`],
  ];
}

/** Why the transfers were not tried, or null if they were. */
export function noTransfers(steps) {
  if (!steps.some((s) => s.skipped)) return null;
  const status = steps.find((s) => s.name === 'BSC testnet status');
  return status?.error ? 'The balance could not be read, so no transfer was tried.' : 'This address held less than 0.001 test BNB, so no transfer was tried.';
}

export function outcome(step) {
  if (step.error) return `failed: ${step.error}`;
  if (!step.result?.hash) return 'ok';
  return `${step.result.status}${step.result.block ? `, block ${step.result.block}` : ''}`;
}

const ROUTES = { mixnet: 'Through the mixnet', clearnet: 'In the open, with the reason', removed: 'Removed', blocked: 'Blocked' };

// digest: the line shown while a section is folded. group: the column that becomes headings
// in HTML. short: a phone shows the cells of a row in line. long: the column holds hashes.
function sections(r) {
  const count = (route) => r.flows.filter((f) => f.route === route).length;
  const { first, repeat } = timing(r.latency);
  const refused = r.connections.filter((c) => /blocked|refused/.test(c.why ?? '')).length;
  const idle = noTransfers(r.steps);
  const steps = r.steps.filter((s) => !s.skipped);
  const failed = steps.filter((s) => !s.ok).length;
  return [
    {
      title: 'Every flow',
      digest: `${count('mixnet')} mixed, ${count('clearnet')} in the open, ${count('removed')} removed, ${count('blocked')} blocked`,
      head: ['flow', 'route', 'why', 'how it is checked'],
      group: 1,
      rows: r.flows.map((f) => [f.flow, f.route, f.why, f.proof]),
    },
    {
      title: 'Source IP',
      digest: r.sourceIp.mixnet ? `${r.sourceIp.mixnet} through the mixnet, ${r.sourceIp.direct ?? 'not measured'} direct` : 'not measured',
      lines: [`Echo service: ${r.sourceIp.service}`, `Through the mixnet: ${r.sourceIp.mixnet ?? 'not measured'}`, `Direct (masked): ${r.sourceIp.direct ?? 'not measured'}`,
        r.sourceIp.different === null ? 'different: not known, one of the two was not measured in this run' : `different: ${r.sourceIp.different ? 'yes' : 'no'}`],
    },
    {
      title: 'Bypass check',
      digest: `${blockedCount(r)} of ${r.bypass.probes.length} direct attempts blocked`,
      lines: [`Mechanism: ${r.bypass.mechanism}`, `Limits: ${r.bypass.limits}`],
      head: ['probe', 'result'],
      short: true,
      rows: r.bypass.probes.map((p) => [p.probe, p.result]),
    },
    {
      title: 'Latency (median)',
      digest: repeat ? `${repeat}; the first to each server ${first}` : 'too few answers to compare',
      head: ['flow', 'sent', 'ok', 'mixnet ms', 'direct ms', 'direct samples'],
      short: true,
      rows: r.latency.map((l) => [l.flow, l.sent, l.ok, l.mixnetMs ?? '-', l.directMs ?? '-', l.directSamples]),
    },
    {
      title: 'Connections seen outside the mixnet',
      digest: `${r.connections.length - refused - r.unexplained} explained, ${refused} refused, ${r.unexplained} unexplained`,
      head: ['destination', 'when', 'why'],
      short: true,
      rows: r.connections.map((c) => [c.target, c.when, c.why ?? 'UNEXPLAINED']),
    },
    {
      title: 'Wallet actions',
      digest: `${steps.length - failed} done, ${failed} failed${idle ? ', no transfers' : ''}`,
      lines: idle ? [idle] : [],
      head: ['action', 'outcome', 'transaction'],
      short: true,
      long: 2,
      rows: steps.map((s) => [s.name, outcome(s), s.result?.hash ?? '']),
    },
    {
      title: 'Run',
      digest: r.generatedAt,
      lines: [`Environment: ${r.environment}`, `Generated: ${r.generatedAt}`, `Tunnel setup: ${r.tunnelSetupMs} ms`, `Verdict: ${r.pass ? 'PASS' : 'FAIL'} (${r.unexplained} unexplained connections outside the mixnet, ${r.bypass.probes.length - blockedCount(r)} bypass probes that got through)`],
    },
  ];
}

export function toMarkdown(r) {
  const cell = (v) => String(v).replaceAll('|', '\\|');
  const row = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  const { title, text } = verdict(r);
  return `# Routing report\n\n**${title}.** ${text}\n\n${numbers(r).map(([n, what]) => `- ${n}: ${what}`).join('\n')}\n\n${sections(r).map((s) => [
    `## ${s.title}`,
    ...(s.lines ?? []).map((l) => `- ${l}`),
    ...(s.head ? ['', row(s.head), row(s.head.map(() => '---')), ...s.rows.map(row)] : []),
  ].join('\n')).join('\n\n')}\n`;
}

export const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The roles keep it a table for screen readers when a phone lays the rows out as cards.
function tableHtml({ head, rows, group, short, long }) {
  const shown = head.map((_, i) => i).filter((i) => i !== group);
  const body = rows.map((row, n) => {
    const heading = group !== undefined && row[group] !== rows[n - 1]?.[group]
      ? `<tr role="row" class="group"><th role="rowheader" colspan="${shown.length}">${escape(ROUTES[row[group]] ?? row[group])}</th></tr>` : '';
    return `${heading}<tr role="row">${shown.filter((i) => row[i] !== '').map((i) => `<td role="cell" data-label="${escape(head[i])}"${i === long ? ' class="long"' : ''}>${escape(row[i])}</td>`).join('')}</tr>`;
  }).join('');
  return `<table role="table"${short ? ' class="short"' : ''}><thead role="rowgroup"><tr role="row">${shown.map((i) => `<th role="columnheader">${escape(head[i])}</th>`).join('')}</tr></thead><tbody role="rowgroup">${body}</tbody></table>`;
}

// A range such as 0.9-1.7 s stays on one line.
const text = (v) => escape(v).replace(/[\d.]+-[\d.]+ s\b/g, '<span class="keep">$&</span>');

/** Verdict, three numbers, then the sections, folded. level: the heading level to start at. */
export function sectionsHtml(r, { own, level = 2 } = {}) {
  const found = verdict(r, own);
  return `<div class="verdict ${found.tone}"><h${level}>${escape(found.title)}</h${level}><p>${escape(found.text)}</p></div>
<ul class="numbers">${numbers(r).map(([n, what]) => `<li><strong>${escape(n)}</strong> <span>${text(what)}</span></li>`).join('')}</ul>
${sections(r).map((s) => `<details class="fold"><summary><h${level}>${escape(s.title)}</h${level}><span>${text(s.digest)}</span></summary>${
    (s.lines ?? []).map((l) => `<p>${escape(l)}</p>`).join('')}${s.head ? tableHtml(s) : ''}</details>`).join('\n')}`;
}

export function toHtml(r) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sealwire routing report</title><style>${REPORT_CSS}main{max-width:980px;margin:0 auto;padding:20px 16px 60px}</style></head><body><main><h1>Sealwire routing report</h1>\n${sectionsHtml(r)}\n</main></body></html>\n`;
}
