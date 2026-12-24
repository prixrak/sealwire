// Stands in for the mixnet client in the page test: canned answers, no network at all.
// A test may set window.stubTunnel = { setupMs, setupError, replyMs, funded, deadHost }.
const word = (hex) => `0x${hex.padStart(64, '0')}`;
const symbol = `0x${'20'.padStart(64, '0')}${'4'.padStart(64, '0')}${'57424e42'.padEnd(64, '0')}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms ?? 0));
const set = globalThis.stubTunnel ?? {};
let sent = 0;

export const setupMixTunnel = async () => {
  await wait(set.setupMs);
  if (set.setupError) throw new Error(set.setupError);
};

export async function mixFetch(url, init) {
  await wait(set.replyMs);
  if (set.deadHost && String(url).includes(set.deadHost)) throw new Error('no answer from the exit gateway');
  if (String(url).includes('ipify')) return new Response('192.0.2.7');
  const { id, method, params } = JSON.parse(init.body);
  const opbnb = String(url).includes('opbnb');
  const result = {
    eth_chainId: opbnb ? '0x15eb' : '0x61', eth_blockNumber: '0x10', eth_getBalance: set.funded ? '0x2386f26fc10000' : '0x0', eth_getTransactionCount: '0x0',
    eth_call: params?.[0]?.data?.startsWith('0x95d89b41') ? symbol : word('0'),
    eth_gasPrice: '0x3b9aca00', eth_estimateGas: '0x5208',
    eth_sendRawTransaction: method === 'eth_sendRawTransaction' ? word((sent += 1).toString(16)) : null,
    eth_getTransactionReceipt: { transactionHash: params?.[0], blockNumber: '0x11', blockHash: word('1'), status: '0x1', logs: [], cumulativeGasUsed: '0x1', gasUsed: '0x1', effectiveGasPrice: '0x1', type: '0x0', transactionIndex: '0x0' },
  }[method];
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
}
