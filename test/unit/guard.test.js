import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import dgram from 'node:dgram';
import { exec } from 'node:child_process';
import { events, installGuard, setPhase } from '../../src/node/guard.js';

// A local server stands in for "the outside world": it counts what really arrives.
let server;
let port;
let hits = 0;
before(async () => {
  server = http.createServer((_req, res) => { hits += 1; res.end('ok'); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  installGuard();
  setPhase('sealed');
});
after(() => server.close());

const blocked = (error) => /clearnet egress blocked/.test(`${error?.message} ${error?.cause?.message}`);

test('fetch cannot leave', async () => {
  await assert.rejects(fetch(`http://127.0.0.1:${port}/`), blocked);
});
test('http.get cannot leave', () => {
  assert.throws(() => http.get(`http://127.0.0.1:${port}/`), blocked);
});
test('raw TCP and TLS cannot leave', () => {
  assert.throws(() => net.connect(port, '127.0.0.1'), blocked);
  assert.throws(() => tls.connect({ port, host: '127.0.0.1' }), blocked);
});
test('WebSocket cannot leave', async () => {
  const before = events().length;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/`);
  await new Promise((resolve) => { socket.onerror = resolve; socket.onopen = () => assert.fail('opened'); });
  assert.ok(events().slice(before).some((e) => e.verdict === 'blocked'));
});
test('DNS, UDP and child processes cannot leave', () => {
  assert.throws(() => dns.lookup('example.com', () => {}), blocked);
  assert.throws(() => dns.promises.resolve4('example.com'), blocked);
  const udp = dgram.createSocket('udp4');
  assert.throws(() => udp.send('x', 53, '127.0.0.1'), blocked);
  udp.close();
  assert.throws(() => exec('true'), blocked);
});
test('nothing reached the server', () => {
  assert.equal(hits, 0);
});
test('a labelled baseline phase is the only way out', async () => {
  setPhase('baseline');
  assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
  setPhase('sealed');
  assert.equal(hits, 1);
});
