// Page-side leak guard. It must be imported before anything that could make a request.
// Layer 1: the browser's own request APIs are replaced on the page, so a mistake in this
// app or in a library throws and is logged. Layer 2: the content security policy in
// index.html, which the browser enforces even if layer 1 is bypassed.
// The Nym client runs in its own worker and is covered by layer 2 only.
export const log = [];
export const violations = [];

const refuse = (api, target) => {
  log.push({ api, target: String(target).slice(0, 200), at: Date.now() });
  throw new Error(`clearnet egress blocked: ${api} ${target}`);
};

export const original = { fetch: window.fetch.bind(window) };

window.fetch = async (input) => refuse('fetch', input?.url ?? input);
XMLHttpRequest.prototype.open = (_method, url) => refuse('XMLHttpRequest', url);
window.WebSocket = function WebSocket(url) { refuse('WebSocket', url); };
window.EventSource = function EventSource(url) { refuse('EventSource', url); };
Navigator.prototype.sendBeacon = (url) => refuse('sendBeacon', url);
window.RTCPeerConnection = function RTCPeerConnection() { refuse('WebRTC', 'peer connection'); };
window.webkitRTCPeerConnection = window.RTCPeerConnection;
window.open = (url) => refuse('window.open', url);

document.addEventListener('securitypolicyviolation', (e) => violations.push({ directive: e.effectiveDirective, target: e.blockedURI, at: Date.now() }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 250));
const TARGET = 'https://api.ipify.org';

// Tries every direct route on purpose and reports what happened to each. `onResult` is
// called after each attempt and awaited, so the page can show them one by one.
export async function runProbes(onResult = () => {}) {
  const results = [];
  const report = (result) => { results.push(result); return onResult(result); };
  const byGuard = async (name, run) => {
    let result = 'NOT BLOCKED';
    try {
      await run();
    } catch (error) {
      if (/clearnet egress blocked/.test(error.message)) result = 'blocked';
    }
    await report({ probe: `${name} (page guard)`, result });
  };
  const byPolicy = async (name, run) => {
    const before = violations.length;
    await run();
    await settle();
    await report({ probe: `${name} (browser content security policy)`, result: violations.length > before ? 'blocked' : 'NOT BLOCKED' });
  };

  await byGuard('fetch', () => window.fetch(TARGET));
  await byGuard('XMLHttpRequest', () => new XMLHttpRequest().open('GET', TARGET));
  await byGuard('WebSocket', () => new window.WebSocket('wss://example.com'));
  await byGuard('sendBeacon', () => navigator.sendBeacon(TARGET));
  await byGuard('EventSource', () => new window.EventSource(TARGET));
  await byGuard('WebRTC', () => new window.RTCPeerConnection());
  await byPolicy('fetch with the unpatched function', () => original.fetch(TARGET).catch(() => {}));
  await byPolicy('image tag', () => { new Image().src = `${TARGET}/pixel.png`; });
  await byPolicy('request from a new worker', () => new Promise((resolve) => {
    const source = `fetch('${TARGET}').then(() => postMessage('sent'), () => postMessage('refused'))`;
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    worker.onmessage = (e) => {
      // The violation is raised inside the worker, so it is counted from the answer.
      if (e.data === 'refused') violations.push({ directive: 'connect-src (worker)', target: TARGET, at: Date.now() });
      worker.terminate();
      resolve();
    };
    setTimeout(resolve, 5000);
  }));
  return results;
}
