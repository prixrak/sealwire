// Turns the guard's log and the agent's timings into the routing report.
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const maskIp = (ip) => (ip.includes(':') ? `${ip.split(':')[0]}:...` : `${ip.split('.')[0]}.x.x.x`);

export function buildReport({ setupMs, ip, mixed, direct, guardEvents, observed, transport, probe, send }) {
  // One row per host and phase; the port is shown when any event carried it.
  const hosts = new Map();
  for (const e of [...guardEvents, ...observed]) {
    const key = `${e.host}|${e.phase}`;
    if (e.port || !hosts.has(key)) hosts.set(key, e.port);
  }
  const clearnet = [...hosts].map(([key, port]) => {
    const [host, phase] = key.split('|');
    const target = port ? `${host}:${port}` : host;
    const blocked = guardEvents.some((e) => e.host === host && e.phase === phase && e.verdict === 'blocked');
    let reason = 'UNEXPLAINED';
    if (blocked) reason = 'blocked by the guard, nothing sent';
    else if (transport.includes(host)) reason = 'Nym tunnel itself (nym-api or entry gateway)';
    else if (phase === 'baseline') reason = 'deliberate direct baseline for this report';
    return { target, phase, reason };
  });
  const flows = [...new Set(mixed.map((f) => `${f.method} ${f.url}`))].map((name) => {
    const of = (list) => list.filter((f) => `${f.method} ${f.url}` === name && f.ok).map((f) => f.ms);
    return { name, sent: mixed.filter((f) => `${f.method} ${f.url}` === name).length, ok: of(mixed).length, mixMs: median(of(mixed)), directMs: median(of(direct)) };
  });
  const unexplained = clearnet.filter((c) => c.reason === 'UNEXPLAINED');

  const markdown = [
    '# Routing report',
    '',
    `Tunnel setup: ${setupMs} ms`,
    `Source IP: mixnet ${ip.mix}, direct ${maskIp(ip.direct)}, different: ${ip.mix !== ip.direct}`,
    `Bypass probe (plain fetch after sealing): ${probe}`,
    `Testnet write: ${send}`,
    '',
    '## Flows through the mixnet',
    '| flow | sent | ok | median mixnet ms | median direct ms |',
    '|---|---|---|---|---|',
    ...flows.map((f) => `| ${f.name} | ${f.sent} | ${f.ok} | ${f.mixMs ?? '-'} | ${f.directMs ?? '-'} |`),
    '',
    '## Connections outside the mixnet',
    '| destination | phase | why |',
    '|---|---|---|',
    ...clearnet.map((c) => `| ${c.target} | ${c.phase} | ${c.reason} |`),
    '',
    `Verdict: ${unexplained.length === 0 ? 'PASS' : 'FAIL'} (${unexplained.length} unexplained clearnet destinations)`,
    '',
  ].join('\n');
  return { markdown, pass: unexplained.length === 0 && ip.mix !== ip.direct, flows, clearnet };
}
