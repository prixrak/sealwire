// Every network flow a wallet like this could make, and what happens to it here.
// route: mixnet | clearnet | removed | blocked
export const FLOWS = [
  { id: 'rpc-read', flow: 'BSC testnet JSON-RPC reads (chain id, block, balance, nonce, gas, contract calls)', route: 'mixnet', why: 'mix-fetch is the only transport the wallet is given', proof: 'unit test: an injected transport sees every call; a plain fetch is stopped' },
  { id: 'rpc-write', flow: 'Signed transaction broadcast (eth_sendRawTransaction)', route: 'mixnet', why: 'signed locally, sent with mix-fetch', proof: 'same as above; fork test' },
  { id: 'rpc-receipt', flow: 'Receipt polling after a send', route: 'mixnet', why: 'own polling loop over mix-fetch, no subscription', proof: 'fork test' },
  { id: 'opbnb', flow: 'opBNB testnet JSON-RPC', route: 'mixnet', why: 'same transport', proof: 'flow log in the receipt' },
  { id: 'echo', flow: 'Source IP check (api.ipify.org)', route: 'mixnet', why: 'shows the address the servers see', proof: 'flow log in the receipt' },
  { id: 'dns-remote', flow: 'DNS lookups of the RPC and echo hosts', route: 'mixnet', why: 'the Nym client resolves names with DNS-over-HTTPS (1.1.1.1, 8.8.8.8, 9.9.9.9) inside the tunnel', proof: 'Node build: the guard sees no local lookup of these names' },
  { id: 'nym-api', flow: 'Network topology (validator.nymtech.net)', route: 'clearnet', why: 'needed before a tunnel exists; reveals that this IP uses Nym, nothing about the wallet', proof: 'listed in the guard log' },
  { id: 'gateway', flow: 'WebSocket to the entry gateway', route: 'clearnet', why: 'it is the first hop of the mixnet; traffic inside is Sphinx-encrypted', proof: 'listed in the guard log' },
  { id: 'dns-local', flow: 'DNS lookups of nym-api and the gateway', route: 'clearnet', why: 'made by the operating system to reach the two hosts above', proof: 'listed in the guard log' },
  { id: 'page', flow: "The page's own files (HTML, script, styles)", route: 'clearnet', why: 'a hosted copy shows your IP to its web host before anything runs; run it locally and nothing leaves the machine', proof: 'browser test: no request to any other origin' },
  { id: 'baseline', flow: 'Direct latency and IP comparison (separate page, on a button)', route: 'clearnet', why: 'deliberate, for this report; queries the zero address, never your wallet', proof: 'separate page with its own policy' },
  { id: 'token-list', flow: 'Remote token list and token icons', route: 'removed', why: 'one token address is built in', proof: 'content security policy: img-src self data:' },
  { id: 'price', flow: 'Price API', route: 'removed', why: 'testnet tokens have no price', proof: 'not in the code; blocked by connect-src' },
  { id: 'explorer', flow: 'Block explorer', route: 'removed', why: 'no clickable explorer link: a click would open it outside the mixnet. The address of the page can be copied', proof: 'no anchor elements to other origins' },
  { id: 'assets', flow: 'Web fonts, CDN scripts, analytics', route: 'removed', why: 'system fonts, bundled script, no analytics', proof: "content security policy: default-src 'none'" },
  { id: 'extension', flow: 'Browser wallet extension (window.ethereum)', route: 'removed', why: 'an extension sends its own RPC calls in clearnet, so the page holds its own testnet key and never asks an extension', proof: 'not in the code' },
  { id: 'subscriptions', flow: 'WebSocket or event-stream subscriptions to RPC', route: 'removed', why: 'HTTP polling through the mixnet instead', proof: 'WebSocket and EventSource are blocked on the page' },
  { id: 'bypass', flow: 'Accidental direct request (fetch, XHR, WebSocket, beacon, EventSource, WebRTC, image)', route: 'blocked', why: 'patched browser APIs plus a content security policy that does not list any RPC host', proof: 'leak tests against a local server that counts hits' },
];
