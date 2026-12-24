# Sealwire

A BNB Chain testnet wallet that only talks through the [Nym mixnet](https://nym.com), and gives
you a signed receipt of every request. See [PRODUCT.md](PRODUCT.md).

## Try it

Node.js 22.17 or newer.

    npm ci --ignore-scripts
    npm run demo          # builds the page and serves it on http://127.0.0.1:8797/

On the page:

1. **Try to leak**: nine direct requests on purpose; each must say `blocked`. Works offline.
2. **Run a session** (optionally with a recipient address): connects to the mixnet, reads BSC and opBNB testnet, writes if the address
   holds test BNB, probes for leaks, shows the routing report, offers report and receipt.
3. **Show a recorded session** (when a recording is bundled): clearly marked, sends nothing.
4. **Check a receipt**: paste `receipt.json`.
5. **Measure the direct connection** (separate page, uses clearnet): adds the "without mixnet"
   column to the next report.

Command line, same session code:

    npm run report        # writes report.html, report.md, report.json, receipt.json
    npm run verify -- receipt.json

To fund the throwaway address: ask the official BNB Chain Telegram bot
(@bnbchain_official_bot) or use https://www.bnbchain.org/en/testnet-faucet (it asks for
0.002 BNB on mainnet). Never put real funds on this key.

## What a judge can check, criterion by criterion

| criterion | where |
|---|---|
| Network-flow coverage | `src/core/flows.js`, shown as "Every flow" in each report |
| Routing report | on the page and `npm run report`: flows, source IP with and without, bypass probes, median latency per flow |
| End-to-end on BNB Chain | `src/core/wallet.js`, `src/core/session.js` |
| BNB stack | BSC testnet, WBNB (BEP-20 and `deposit()` contract call), opBNB testnet, session digest anchored on chain |

## How leaks are prevented

Browser:

- `web/leakguard.js` replaces `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
  `sendBeacon`, `RTCPeerConnection` and `window.open` on the page before anything else runs.
- The content security policy is `default-src 'none'`, with `connect-src` limited to the Nym
  topology API and `wss:`. No RPC, price or echo host is listed, so the browser refuses a direct
  request even from code that escapes the page guard, including inside new workers.

Command line:

- `src/node/guard.js` refuses TCP, TLS, DNS, UDP and child processes after the tunnel is up,
  and an independent `net.client.socket` observer records new connections.

## Limits

- The policy must allow any `wss:` host, because gateway names are chosen at run time. Against
  a direct WebSocket only the page guard stands.
- The policy does not restrict navigation. The page has no links to other sites.
- The page cannot see the sockets of the Nym worker, so the browser report lists the nym-api
  and gateway as declared. `scripts/live-browser.mjs` checks them with Chromium's network log.
- A hosted copy shows your IP to its web host when the page loads. Run it locally to avoid it.
- The Node guard covers one process; native addons and worker threads are outside it.
- The mixnet hides your network address, not your wallet: transactions are public.
- Mixnet requests take seconds. This is not for trading.

## Tests

    npm test                                  # guard, wallet, receipt, report
    CHROME=/path/to/chromium npm run test:browser   # built page: leak probes, policy, receipt, phone width
    ANVIL=/path/to/anvil npm run test:fork    # full funded session on a local fork of BSC testnet

## Third-party code

`@nymproject/mix-fetch` and `@nymproject/mix-tunnel` (Apache-2.0), `viem` (MIT). Build and test
only: `esbuild` (MIT), `playwright-core` (Apache-2.0). Everything else in this repository was
written for the BNB Chain Privacy Hackathon.

## Licence

MIT
