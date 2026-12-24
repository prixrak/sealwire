# Routing report

**The server saw 13.140.148.249, not the sender's own address (20.x.x.x).** PASS: every direct attempt was refused, and no connection outside the mixnet is left unexplained.

- 10 of 10: mixnet requests answered
- 9 of 9: direct attempts blocked
- 0.3-0.7 s: per request (median by type); the first to each server 9-14 s; without the mixnet 0.03-0.22 s

## Every flow

| flow | route | why | how it is checked |
| --- | --- | --- | --- |
| BSC testnet JSON-RPC reads (chain id, block, balance, nonce, gas, contract calls) | mixnet | mix-fetch is the only transport the wallet is given | unit test: an injected transport sees every call; a plain fetch is stopped |
| Signed transaction broadcast (eth_sendRawTransaction) | mixnet | signed locally, sent with mix-fetch | same as above; fork test |
| Receipt polling after a send | mixnet | own polling loop over mix-fetch, no subscription | fork test |
| opBNB testnet JSON-RPC | mixnet | same transport | flow log in the receipt |
| Source IP check (api.ipify.org) | mixnet | shows the address the servers see | flow log in the receipt |
| DNS lookups of the RPC and echo hosts | mixnet | the Nym client resolves names with DNS-over-HTTPS (1.1.1.1, 8.8.8.8, 9.9.9.9) inside the tunnel | Node build: the guard sees no local lookup of these names |
| Network topology (validator.nymtech.net) | clearnet | needed before a tunnel exists; reveals that this IP uses Nym, nothing about the wallet | listed in the guard log |
| WebSocket to the entry gateway | clearnet | it is the first hop of the mixnet; traffic inside is Sphinx-encrypted | listed in the guard log |
| DNS lookups of nym-api and the gateway | clearnet | made by the operating system to reach the two hosts above | listed in the guard log |
| The page's own files (HTML, script, styles) | clearnet | a hosted copy shows your IP to its web host before anything runs; run it locally and nothing leaves the machine | browser test: no request to any other origin |
| Direct latency and IP comparison (separate page, on a button) | clearnet | deliberate, for this report; queries the zero address, never your wallet | separate page with its own policy |
| Remote token list and token icons | removed | one token address is built in | content security policy: img-src self data: |
| Price API | removed | testnet tokens have no price | not in the code; blocked by connect-src |
| Block explorer | removed | no clickable explorer link: a click would open it outside the mixnet. The address of the page can be copied | no anchor elements to other origins |
| Web fonts, CDN scripts, analytics | removed | system fonts, bundled script, no analytics | content security policy: default-src 'none' |
| Browser wallet extension (window.ethereum) | removed | an extension sends its own RPC calls in clearnet, so the page holds its own testnet key and never asks an extension | not in the code |
| WebSocket or event-stream subscriptions to RPC | removed | HTTP polling through the mixnet instead | WebSocket and EventSource are blocked on the page |
| Accidental direct request (fetch, XHR, WebSocket, beacon, EventSource, WebRTC, image) | blocked | patched browser APIs plus a content security policy that does not list any RPC host | leak tests against a local server that counts hits |

## Source IP
- Echo service: api.ipify.org
- Through the mixnet: 13.140.148.249
- Direct (masked): 20.x.x.x
- different: yes

## Bypass check
- Mechanism: page guard over the request APIs, plus the browser content security policy
- Limits: the Nym worker is covered by the policy only; the policy must allow any wss: host because gateway names are picked at run time; page navigation is not restricted by the policy

| probe | result |
| --- | --- |
| fetch (page guard) | blocked |
| XMLHttpRequest (page guard) | blocked |
| WebSocket (page guard) | blocked |
| sendBeacon (page guard) | blocked |
| EventSource (page guard) | blocked |
| WebRTC (page guard) | blocked |
| fetch with the unpatched function (browser content security policy) | blocked |
| image tag (browser content security policy) | blocked |
| request from a new worker (browser content security policy) | blocked |

## Latency (median)

| flow | sent | ok | mixnet ms | direct ms | direct samples |
| --- | --- | --- | --- | --- | --- |
| GET api.ipify.org | 1 | 1 | 13836 | 109 | 1 |
| eth_chainId bsc-testnet-rpc.publicnode.com | 1 | 1 | 9131 | 32 | 3 |
| eth_blockNumber bsc-testnet-rpc.publicnode.com | 1 | 1 | 540 | 36 | 1 |
| eth_getBalance bsc-testnet-rpc.publicnode.com | 1 | 1 | 503 | 31 | 3 |
| eth_call bsc-testnet-rpc.publicnode.com | 2 | 2 | 418 | 39 | 6 |
| eth_getTransactionCount bsc-testnet-rpc.publicnode.com | 1 | 1 | 334 | 36 | 3 |
| eth_chainId opbnb-testnet-rpc.bnbchain.org | 1 | 1 | 13215 | 222 | 3 |
| eth_blockNumber opbnb-testnet-rpc.bnbchain.org | 1 | 1 | 718 | 223 | 1 |
| eth_getBalance opbnb-testnet-rpc.bnbchain.org | 1 | 1 | 629 | 222 | 3 |

## Connections seen outside the mixnet

| destination | when | why |
| --- | --- | --- |
| http://127.0.0.1:8799 | page load | this page's own files |
| validator.nymtech.net:443 | tunnel setup (declared) | Nym network topology |
| entry gateway (wss) | while connected (declared) | first hop of the mixnet |
| fetch https://api.ipify.org | refused | blocked, nothing sent |
| XMLHttpRequest https://api.ipify.org | refused | blocked, nothing sent |
| WebSocket wss://example.com | refused | blocked, nothing sent |
| sendBeacon https://api.ipify.org | refused | blocked, nothing sent |
| EventSource https://api.ipify.org | refused | blocked, nothing sent |
| WebRTC peer connection | refused | blocked, nothing sent |
| connect-src https://api.ipify.org/ | refused | blocked, nothing sent |
| img-src https://api.ipify.org/pixel.png | refused | blocked, nothing sent |
| connect-src (worker) https://api.ipify.org | refused | blocked, nothing sent |

## Wallet actions
- This address held less than 0.001 test BNB, so no transfer was tried.

| action | outcome | transaction |
| --- | --- | --- |
| source IP seen through the mixnet | ok |  |
| BSC testnet status | ok |  |
| opBNB testnet status | ok |  |

## Run
- Environment: Browser, (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/161.0.8219.4 Safari/537.36
- Generated: 2026-12-24T23:04:43.385Z
- Tunnel setup: 3267 ms
- Verdict: PASS (0 unexplained connections outside the mixnet, 0 bypass probes that got through)
