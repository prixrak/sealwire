// BNB testnet wallet. Every JSON-RPC request goes through the `fetchFn` it is given;
// transactions are built and signed locally, so the only calls are the ones listed here.
import {
  createPublicClient, encodeFunctionData, erc20Abi, formatEther, http, keccak256, parseAbi, parseEther,
} from 'viem';
import { bscTestnet, opBNBTestnet } from 'viem/chains';

export const BSC_RPC = 'https://bsc-testnet-rpc.publicnode.com';
export const OPBNB_RPC = 'https://opbnb-testnet-rpc.bnbchain.org';
// Wrapped BNB on BSC testnet: a BEP-20 token whose deposit() turns tBNB into WBNB.
export const WBNB = '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd';
export const AMOUNT = parseEther('0.00001');
// A write is skipped, not tried, below this balance.
export const MIN_BALANCE = parseEther('0.001');

const wbnbAbi = parseAbi(['function deposit() payable']);

// The request got no answer at all, as opposed to a refusal by the node.
const unanswered = (error) => Boolean(error.walk?.((cause) => cause.name === 'TimeoutError' || (cause.name === 'HttpRequestError' && !cause.status)));
// Gives up on the caller's signal even when the transport ignores it.
const aborted = (signal) => new Promise((_, reject) => {
  signal?.addEventListener('abort', () => reject(new DOMException('no answer in time', 'AbortError')), { once: true });
});

export function createWallet({ fetchFn, account, record = () => {}, bscRpc = BSC_RPC, opbnbRpc = OPBNB_RPC, pollMs = 3000, receiptTimeoutMs = 180_000, requestTimeoutMs = 30_000 }) {
  const client = (chain, url, retryCount) => {
    const timedFetch = async (input, init) => {
      const { method } = JSON.parse(init.body);
      const started = performance.now();
      const done = (ok) => record({ url: url, method, ok, ms: Math.round(performance.now() - started) });
      try {
        const response = await Promise.race([fetchFn(input, init), aborted(init.signal)]);
        done(response.ok);
        return response;
      } catch (error) {
        done(false);
        throw error;
      }
    };
    return createPublicClient({ chain, transport: http(url, { fetchFn: timedFetch, timeout: requestTimeoutMs, retryCount, retryDelay: 200 }) });
  };
  // A mixnet request is sometimes lost: reads are asked again, twice at most. Each try is recorded.
  const bsc = client(bscTestnet, bscRpc, 2);
  const opbnb = client(opBNBTestnet, opbnbRpc, 2);
  // A signed transaction goes out once; its hash is known before, so a lost answer is settled by polling.
  const sender = client(bscTestnet, bscRpc, 0);
  const { address } = account;

  const requireChain = async (reader, chain) => {
    const id = await reader.getChainId();
    if (id !== chain.id) throw new Error(`refusing to use chain ${id}, expected ${chain.id}`);
  };

  const tokenBalance = () => bsc.readContract({ address: WBNB, abi: erc20Abi, functionName: 'balanceOf', args: [address] });

  async function send({ to, value = 0n, data }) {
    const nonce = await bsc.getTransactionCount({ address, blockTag: 'pending' });
    const gasPrice = await bsc.getGasPrice();
    const gas = await bsc.estimateGas({ account: address, to, value, data });
    const signed = await account.signTransaction({ type: 'legacy', chainId: bscTestnet.id, nonce, gasPrice, gas: (gas * 12n) / 10n, to, value, data });
    const hash = keccak256(signed);
    try {
      await sender.sendRawTransaction({ serializedTransaction: signed });
    } catch (error) {
      if (!unanswered(error)) throw error;
    }
    const deadline = Date.now() + receiptTimeoutMs;
    for (;;) {
      try {
        const receipt = await bsc.getTransactionReceipt({ hash });
        return { hash, status: receipt.status, block: String(receipt.blockNumber) };
      } catch (error) {
        // Not mined yet, or one slow request: keep asking until the deadline.
        if (Date.now() > deadline) return { hash, status: 'unconfirmed', block: null };
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  return {
    address,
    async status() {
      await requireChain(bsc, bscTestnet);
      const [block, balance, wbnb, nonce] = [
        await bsc.getBlockNumber(),
        await bsc.getBalance({ address }),
        await tokenBalance(),
        await bsc.getTransactionCount({ address }),
      ];
      const symbol = await bsc.readContract({ address: WBNB, abi: erc20Abi, functionName: 'symbol' });
      return { chain: 'BSC testnet (97)', block: String(block), tbnb: formatEther(balance), token: symbol, tokenBalance: formatEther(wbnb), nonce, funded: balance >= MIN_BALANCE };
    },
    async opbnbStatus() {
      await requireChain(opbnb, opBNBTestnet);
      return { chain: 'opBNB testnet (5611)', block: String(await opbnb.getBlockNumber()), tbnb: formatEther(await opbnb.getBalance({ address })) };
    },
    // Contract call: deposit() on the WBNB contract.
    wrap: () => send({ to: WBNB, value: AMOUNT, data: encodeFunctionData({ abi: wbnbAbi, functionName: 'deposit' }) }),
    // BEP-20 transfer.
    transferToken: (to = address) => send({ to: WBNB, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, AMOUNT] }) }),
    transferBnb: (to = address) => send({ to, value: AMOUNT }),
    // Writes a 32-byte session digest on chain: a zero-value transaction to yourself.
    anchor: (digest) => send({ to: address, data: digest }),
  };
}
