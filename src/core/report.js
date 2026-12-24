// Routing report as data, Markdown and a standalone HTML page.
import { FLOWS } from './flows.js';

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
  const leaked = probes.filter((p) => p.result !== 'blocked');
  const directIp = maskIp(direct?.ip);
  const data = {
    generatedAt,
    environment,
    tunnelSetupMs: setupMs,
    sourceIp: { service: 'api.ipify.org', mixnet: mixIp, direct: directIp, different: direct?.ip && mixIp ? direct.ip !== mixIp : null, directMeasuredAt: direct?.measuredAt ?? null },
    bypass: { mechanism: watcher, probes, limits },
    latency: latencyRows(mixed, direct?.flows ?? []),
    connections,
    unexplained: unexplained.length,
    steps,
    flows: FLOWS,
    pass: unexplained.length === 0 && leaked.length === 0 && probes.length > 0,
  };
  return { ...data, markdown: toMarkdown(data), html: toHtml(data) };
}

function sections(r) {
  const comparison = r.sourceIp.different === null ? 'direct address not measured in this run' : `different: ${r.sourceIp.different}`;
  return [
    { title: 'Run', lines: [`Environment: ${r.environment}`, `Generated: ${r.generatedAt}`, `Tunnel setup: ${r.tunnelSetupMs} ms`, `Verdict: ${r.pass ? 'PASS' : 'FAIL'} (${r.unexplained} unexplained connections outside the mixnet, ${r.bypass.probes.filter((p) => p.result !== 'blocked').length} bypass probes that got through)`] },
    { title: 'Every flow', head: ['flow', 'route', 'why', 'how it is checked'], rows: r.flows.map((f) => [f.flow, f.route, f.why, f.proof]) },
    { title: 'Source IP', lines: [`Echo service: ${r.sourceIp.service}`, `Through the mixnet: ${r.sourceIp.mixnet ?? 'not measured'}`, `Direct (masked): ${r.sourceIp.direct ?? 'not measured'}`, comparison] },
    { title: 'Bypass check', lines: [`Mechanism: ${r.bypass.mechanism}`, `Limits: ${r.bypass.limits}`], head: ['probe', 'result'], rows: r.bypass.probes.map((p) => [p.probe, p.result]) },
    { title: 'Latency (median)', head: ['flow', 'sent', 'ok', 'mixnet ms', 'direct ms', 'direct samples'], rows: r.latency.map((l) => [l.flow, l.sent, l.ok, l.mixnetMs ?? '-', l.directMs ?? '-', l.directSamples]) },
    { title: 'Connections seen outside the mixnet', head: ['destination', 'when', 'why'], rows: r.connections.map((c) => [c.target, c.when, c.why ?? 'UNEXPLAINED']) },
    { title: 'Wallet actions', head: ['action', 'outcome'], rows: r.steps.map((s) => [s.name, s.skipped ? `skipped: ${s.skipped}` : s.error ? `failed: ${s.error}` : s.result?.hash ? `${s.result.status} ${s.result.hash}` : 'ok']) },
  ];
}

export function toMarkdown(r) {
  const cell = (v) => String(v).replaceAll('|', '\\|');
  const row = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  return `# Routing report\n\n${sections(r).map((s) => [
    `## ${s.title}`,
    ...(s.lines ?? []).map((l) => `- ${l}`),
    ...(s.head ? ['', row(s.head), row(s.head.map(() => '---')), ...s.rows.map(row)] : []),
  ].join('\n')).join('\n\n')}\n`;
}

const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function sectionsHtml(r) {
  return sections(r).map((s) => `<section><h2>${escape(s.title)}</h2>${(s.lines ?? []).map((l) => `<p>${escape(l)}</p>`).join('')}${
    s.head ? `<div class="scroll"><table><thead><tr>${s.head.map((h) => `<th>${escape(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((row) => `<tr>${row.map((v, i) => `<td data-label="${escape(s.head[i])}">${escape(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''
  }</section>`).join('\n');
}

export function toHtml(r) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sealwire routing report</title><style>body{font:15px/1.5 system-ui,sans-serif;margin:24px auto;max-width:980px;padding:0 16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;vertical-align:top;font-size:13px;word-break:break-word}.scroll{overflow-x:auto}</style></head><body><h1>Sealwire routing report</h1>\n${sectionsHtml(r)}\n</body></html>\n`;
}
