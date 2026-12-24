# Routing report

**The server saw 138.201.94.50, not the sender's own address (20.x.x.x).** PASS: every direct attempt was refused, and no connection outside the mixnet is left unexplained.

- 10 of 10: mixnet requests answered
- 3 of 3: direct attempts blocked
- 0.21-2.4 s: per request (median by type); the first to each server 9-15 s; without the mixnet 0.03-0.23 s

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
- Through the mixnet: 138.201.94.50
- Direct (masked): 20.x.x.x
- different: yes

## Bypass check
- Mechanism: in-process default-deny guard (TCP, TLS, DNS, UDP, child processes) and an independent net.client.socket observer
- Limits: one Node process; native addons and worker threads are outside it; a firewall rule on the host is the stronger control

| probe | result |
| --- | --- |
| plain fetch to the echo service | blocked |
| plain fetch to the RPC | blocked |
| local DNS lookup | blocked |

## Latency (median)

| flow | sent | ok | mixnet ms | direct ms | direct samples |
| --- | --- | --- | --- | --- | --- |
| GET api.ipify.org | 1 | 1 | 8710 | 138 | 1 |
| eth_chainId bsc-testnet-rpc.publicnode.com | 1 | 1 | 14911 | 42 | 3 |
| eth_blockNumber bsc-testnet-rpc.publicnode.com | 1 | 1 | 436 | 40 | 1 |
| eth_getBalance bsc-testnet-rpc.publicnode.com | 1 | 1 | 210 | 36 | 3 |
| eth_call bsc-testnet-rpc.publicnode.com | 2 | 2 | 1412 | 42 | 6 |
| eth_getTransactionCount bsc-testnet-rpc.publicnode.com | 1 | 1 | 519 | 34 | 3 |
| eth_chainId opbnb-testnet-rpc.bnbchain.org | 1 | 1 | 14232 | 235 | 3 |
| eth_blockNumber opbnb-testnet-rpc.bnbchain.org | 1 | 1 | 438 | 229 | 1 |
| eth_getBalance opbnb-testnet-rpc.bnbchain.org | 1 | 1 | 2357 | 229 | 3 |

## Connections seen outside the mixnet

| destination | when | why |
| --- | --- | --- |
| validator.nymtech.net:443 | setup | the Nym tunnel itself (nym-api, entry gateway, or their DNS) |
| exits-nl-22.aurorasky.org:9001 | setup | the Nym tunnel itself (nym-api, entry gateway, or their DNS) |
| api.ipify.org:443 | sealed | refused by the guard, nothing sent |
| bsc-testnet-rpc.publicnode.com:443 | sealed | refused by the guard, nothing sent |
| example.com | sealed | refused by the guard, nothing sent |
| api.ipify.org:443 | baseline | deliberate direct baseline for this report |
| bsc-testnet-rpc.publicnode.com:443 | baseline | deliberate direct baseline for this report |
| opbnb-testnet-rpc.bnbchain.org:443 | baseline | deliberate direct baseline for this report |

## Wallet actions
- This address held less than 0.001 test BNB, so no transfer was tried.

| action | outcome | transaction |
| --- | --- | --- |
| source IP seen through the mixnet | ok |  |
| BSC testnet status | ok |  |
| opBNB testnet status | ok |  |

## Run
- Environment: Node 22.23.2, linux
- Generated: 2026-12-24T23:02:53.227Z
- Tunnel setup: 3814 ms
- Verdict: PASS (0 unexplained connections outside the mixnet, 0 bypass probes that got through)
