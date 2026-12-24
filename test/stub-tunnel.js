// Stands in for the mixnet client in the page test: canned answers, no network at all.
const word = (hex) => `0x${hex.padStart(64, '0')}`;
const symbol = `0x${'20'.padStart(64, '0')}${'4'.padStart(64, '0')}${'57424e42'.padEnd(64, '0')}`;

export const setupMixTunnel = async () => {};
export async function mixFetch(url, init) {
  if (String(url).includes('ipify')) return new Response('192.0.2.7');
  const { id, method, params } = JSON.parse(init.body);
  const opbnb = String(url).includes('opbnb');
  const result = {
    eth_chainId: opbnb ? '0x15eb' : '0x61', eth_blockNumber: '0x10', eth_getBalance: '0x0', eth_getTransactionCount: '0x0',
    eth_call: params?.[0]?.data?.startsWith('0x95d89b41') ? symbol : word('0'),
  }[method];
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
}
