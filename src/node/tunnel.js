// Starts the Nym tunnel inside the guard's setup phase, then seals the process.
import { performance } from 'node:perf_hooks';
import { installGuard, setPhase } from './guard.js';

export async function openTunnel(options = {}) {
  installGuard();
  const { setupMixTunnel, mixFetch } = await import('@nymproject/mix-fetch');
  const started = performance.now();
  setPhase('setup');
  try {
    await setupMixTunnel(options);
  } finally {
    setPhase('sealed');
  }
  return { fetch: mixFetch, setupMs: Math.round(performance.now() - started) };
}
