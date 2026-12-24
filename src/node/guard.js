// Default-deny egress guard for one Node process.
//
// Phases:
//   setup    - only the Nym tunnel is starting; every host it contacts is recorded as "transport".
//   sealed   - application phase; a direct connection is allowed to transport hosts only.
//   baseline - explicit, labelled direct requests for the report (source IP and latency).
//
// Limits: this is an in-process guard (net, tls, http, fetch, WebSocket, DNS, UDP, child
// processes). A native addon or a worker thread is outside it; an OS firewall would be needed.
import net from 'node:net';
import dns from 'node:dns';
import dgram from 'node:dgram';
import childProcess from 'node:child_process';
import dc from 'node:diagnostics_channel';
import { syncBuiltinESMExports } from 'node:module';

export class LeakError extends Error {
  constructor(what) {
    super(`clearnet egress blocked: ${what}`);
    this.name = 'LeakError';
  }
}

const state = { phase: 'sealed', transport: new Set(), events: [], observed: [], installed: false };

export const setPhase = (phase) => { state.phase = phase; };
export const transportHosts = () => [...state.transport];
export const events = () => state.events.slice();
export const observed = () => state.observed.slice();

function check(kind, host, port) {
  const target = `${host}${port ? `:${port}` : ''}`;
  let verdict = 'blocked';
  if (state.phase === 'setup') { state.transport.add(host); verdict = 'transport'; }
  else if (state.transport.has(host)) verdict = 'transport';
  else if (state.phase === 'baseline') verdict = 'baseline';
  state.events.push({ kind, host, port, phase: state.phase, verdict });
  if (verdict === 'blocked') throw new LeakError(`${kind} ${target}`);
}

function deny(kind, what) {
  state.events.push({ kind, host: what, phase: state.phase, verdict: 'blocked' });
  throw new LeakError(`${kind} ${what}`);
}

function socketTarget(args) {
  // net.connect() passes its arguments already normalised as [options, callback].
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (typeof first === 'object' && first !== null) {
    return first.path ? { host: `unix:${first.path}` } : { host: first.host ?? 'localhost', port: Number(first.port) };
  }
  if (typeof first === 'string' && Number.isNaN(Number(first))) return { host: `unix:${first}` };
  return { host: typeof args[1] === 'string' ? args[1] : 'localhost', port: Number(first) };
}

export function installGuard() {
  if (state.installed) return;
  state.installed = true;

  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function guardedConnect(...args) {
    const { host, port } = socketTarget(args);
    check('tcp', host, port);
    return connect.apply(this, args);
  };

  const wrapDns = (object, name) => {
    const original = object[name];
    if (typeof original !== 'function') return;
    object[name] = function guardedDns(host, ...rest) {
      check(`dns.${name}`, host);
      return original.call(this, host, ...rest);
    };
  };
  for (const target of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
    for (const name of Object.getOwnPropertyNames(target)) {
      if (name === 'lookup' || name === 'reverse' || name.startsWith('resolve')) wrapDns(target, name);
    }
  }

  for (const name of ['send', 'connect']) {
    dgram.Socket.prototype[name] = () => deny('udp', name);
  }
  for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
    childProcess[name] = () => deny('child_process', name);
  }
  syncBuiltinESMExports();

  // Second, independent observer: it only records, so a gap in the patches above shows up.
  dc.subscribe('net.client.socket', ({ socket }) => {
    const phase = state.phase;
    let name;
    socket.once('lookup', (_e, _a, _f, host) => { name = host; });
    socket.once('connectionAttempt', (ip, port) => state.observed.push({ host: name ?? ip, port, phase }));
  });
}
