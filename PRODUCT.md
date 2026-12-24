# Sealwire

A BNB Chain testnet wallet that can only talk through the Nym mixnet, and hands you a signed
receipt of every request it made.

## Who needs it

Anyone who checks or moves funds from a connection that identifies them: at home, at work, on a
phone plan. Each balance check tells an RPC server "this wallet address is at this internet
address". The same goes for bots and agents that poll a wallet all day.

## The one thing it does better than a mixnet demo

A demo sends a request through the mixnet and shows a new IP. Sealwire makes the claim
checkable for a whole wallet session:

- there is no other route: page code is stopped by a guard, and the browser itself refuses RPC
  hosts through the content security policy;
- every flow a wallet normally has is listed: routed, removed, or clearnet with the reason;
- the session ends with a receipt: flows and outcomes, signed by the wallet key, with a digest
  of the session written on BSC testnet when the address is funded;
- "Try to leak" lets anyone attack the guard themselves.

## What it is not

Not on-chain privacy: transactions are public. Not anonymity from the RPC provider about which
wallet is asked about: only your network address is hidden. Testnet only, with a throwaway key.

## Scope

BSC testnet: status, WBNB deposit (contract call), BEP-20 transfer, tBNB transfer, digest
anchor. opBNB testnet: balance and block. Greenfield is left out: storing a receipt there needs
a bridge and a second SDK with its own network flows, for no gain to the user here.
