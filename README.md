# Mixnet-only BNB testnet wallet agent

A small wallet agent for BNB Smart Chain testnet (chain 97). Its RPC and API requests are sent
through the Nym mixnet with `@nymproject/mix-fetch`, a default-deny guard blocks every other
direct connection, and each run writes a routing report listing every flow.

## Run

Node.js 22.17 or newer.

    npm ci --ignore-scripts
    npm test          # offline: leak tests and report tests
    npm run report    # live: writes report.md and report.json

`RPC_URLS` (comma separated) overrides the testnet RPC endpoints.

## How leaks are prevented and detected

- `src/guard.js` patches TCP/TLS connect (so `fetch`, `http`, `https`, `WebSocket`), DNS, UDP and
  child processes. After the tunnel is up, only the hosts the tunnel itself contacted during setup
  are reachable directly.
- `net.client.socket` diagnostics record new connections independently of the guard.
- The report fails on any clearnet destination it cannot explain.
- `npm test` fails if a direct request reaches a local server, or if an agent wired to plain
  `fetch` is not stopped.

## Clearnet exceptions

- The Nym client itself: nym-api and the entry gateway.
- The direct baseline used for the source IP and latency comparison, run last and labelled.

## Limits

- One process only. Native addons and worker threads are outside the guard; a firewall rule on the
  host is the stronger control.
- Hosts contacted during tunnel setup stay reachable directly.
- The exit node and the RPC provider still see the request, and a signed transaction is public
  on chain. The mixnet hides the sender's network address, not the on-chain address.

## Status

The write path (`selfSend`) needs test BNB on the throwaway address in `.throwaway-key`.
Never put real funds on that key.

## Licence

MIT
