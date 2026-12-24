# Sealwire

A BNB Chain testnet wallet that only talks through the [Nym mixnet](https://nym.com), and gives
you a signed receipt of every request. See [PRODUCT.md](PRODUCT.md).

## Try it

Node.js 22.17 or newer.

    npm ci --ignore-scripts
    npm run demo          # builds the page and serves it on http://127.0.0.1:8797/

On the page:

1. **Show a recorded session**: replays the run of 2026-12-24 at 10x speed, clearly marked, sends
   nothing. The picture of the route lights up as far as each request got.
2. **Try to leak**: nine direct requests on purpose; each mark must turn to `blocked`. Works offline.
3. **Run a session** (optionally with a recipient address): connects to the mixnet, reads BSC and
   opBNB testnet, writes if the address holds test BNB, probes for leaks, then shows the verdict,
   three numbers and the full routing report in folded sections, and offers report and receipt.
4. **Check a receipt**: filled in after a session, or paste `receipt.json`.
5. **Measure the direct connection** (separate page, uses clearnet): adds the "without mixnet"
   column to the next report.

Command line, same session code:

    npm run report        # writes report.html, report.md, report.json, receipt.json
    npm run verify -- receipt.json

To fund the throwaway address: ask the official BNB Chain Telegram bot
(@bnbchain_official_bot) or use https://www.bnbchain.org/en/testnet-faucet (it asks for
0.002 BNB on mainnet). Never put real funds on this key.

## Verified

Run of 2026-12-24 on a Linux virtual machine, through the real Nym mixnet, with a throwaway
address that held no test BNB. Files are in `evidence/`.

| | page in headless Chromium | command line, Node 22 |
|---|---|---|
| tunnel setup | 3.3 s | 3.8 s |
| source IP differs from direct | yes | yes |
| reads on BSC testnet and opBNB testnet | ok | ok |
| direct requests tried on purpose | 9 of 9 blocked | 3 of 3 blocked |
| unexplained connections | 0 | 0 |
| median, repeat requests to a host | about 0.3 to 0.7 s (direct 0.03 to 0.22 s) | about 0.2 to 2.4 s (direct 0.03 to 0.24 s) |
| first request to a new host | about 9 to 14 s | about 9 to 15 s |

Chromium's own network log for that session (`evidence/browser/net.json`) lists only the local
page, `validator.nymtech.net` and one gateway WebSocket: no RPC host and no echo host was
resolved or requested by the browser outside the mixnet.

The mixnet sometimes loses a request: in one earlier session the first BSC read timed out. Reads are
now asked again, twice at most, and every try is in the report. A transaction is sent once and, if
the answer is lost, settled by its hash.

Sample sizes are small: one session in each column, one to six requests per flow.

**Not verified:** no transaction has been confirmed on the public testnet (the address was not
funded). The writes are tested on a local fork of BSC testnet only. The page has not been run on
a phone, in Safari or in Firefox.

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
    CHROME=/path/to/chromium npm run test:browser   # built page: every state, leak probes, policy, receipt, phone, contrast
    ANVIL=/path/to/anvil npm run test:fork    # full funded session on a local fork of BSC testnet

    CHROME=/path/to/chromium node scripts/screenshots.mjs    # after a build: evidence/screenshots/

The page tests use a stand-in for the mixnet client, so they need no network. The pictures show the
recorded session.

`box-run.sh` repeats the live runs on a Linux machine without installing anything system-wide.

## Third-party code

`@nymproject/mix-fetch` and `@nymproject/mix-tunnel` (Apache-2.0), `viem` (MIT). Build and test
only: `esbuild` (MIT), `playwright-core` (Apache-2.0). Everything else in this repository was
written for the BNB Chain Privacy Hackathon.

## Licence

MIT
