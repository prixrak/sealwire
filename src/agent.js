// A small BNB Smart Chain testnet wallet agent. Every RPC request goes through `fetchFn`.
import { createPublicClient, createWalletClient, formatEther, http } from 'viem';
import { bscTestnet } from 'viem/chains';

export function createAgent({ rpcUrl, fetchFn, account, record = () => {} }) {
  const timedFetch = async (input, init) => {
    const method = JSON.parse(init.body).method;
    const started = performance.now();
    const finish = (ok) => record({ url: String(rpcUrl), method, ok, ms: Math.round(performance.now() - started) });
    try {
      const response = await fetchFn(input, init);
      finish(response.ok);
      return response;
    } catch (error) {
      finish(false);
      throw error;
    }
  };
  const transport = http(rpcUrl, { fetchFn: timedFetch, timeout: 60_000, retryCount: 0 });
  const reader = createPublicClient({ chain: bscTestnet, transport });
  const signer = createWalletClient({ account, chain: bscTestnet, transport });

  return {
    async status() {
      const chainId = await reader.getChainId();
      if (chainId !== bscTestnet.id) throw new Error(`refusing to run on chain ${chainId}`);
      return {
        chainId,
        block: await reader.getBlockNumber(),
        gasPrice: await reader.getGasPrice(),
        balance: await reader.getBalance({ address: account.address }),
        nonce: await reader.getTransactionCount({ address: account.address }),
      };
    },
    // Sends a zero-value transaction to itself: the smallest end-to-end write.
    async selfSend() {
      const hash = await signer.sendTransaction({ to: account.address, value: 0n, gas: 21_000n });
      const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
      return { hash, status: receipt.status, block: receipt.blockNumber };
    },
    format: (status) => `block ${status.block}, balance ${formatEther(status.balance)} tBNB, nonce ${status.nonce}`,
  };
}
