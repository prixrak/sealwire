// One wallet session: status, the on-chain actions (when funded), then the anchor
// and the signed receipt. Used by the web page and by the command line.
import { digest, signReceipt } from './receipt.js';

export const ECHO = 'https://api.ipify.org';
const short = (error) => String(error.details ?? error.shortMessage ?? error.message).split('\n')[0].slice(0, 160);

export async function echoIp(fetchFn, record) {
  for (let left = 2; ; left -= 1) {
    const started = performance.now();
    const done = (ok) => record?.({ url: ECHO, method: 'GET', ok, ms: Math.round(performance.now() - started) });
    try {
      const signal = AbortSignal.timeout(30_000);
      const late = new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason), { once: true }); });
      const ip = (await Promise.race([fetchFn(ECHO, { signal }).then((response) => response.text()), late])).trim();
      done(true);
      return ip;
    } catch (error) {
      done(false);
      if (left === 0) throw error;
    }
  }
}

export async function runSession({ wallet, account, fetchFn, flows, log = () => {}, environment, recipient }) {
  const startedAt = new Date().toISOString();
  const steps = [];
  const step = async (name, run) => {
    log(`${name}...`);
    try {
      const result = await run();
      steps.push({ name, ok: !['reverted', 'unconfirmed'].includes(result?.status), result });
      log(`${name}: ${typeof result === 'string' ? result : Object.entries(result).map(([k, v]) => `${k} ${v}`).join(', ')}`);
      return result;
    } catch (error) {
      steps.push({ name, ok: false, error: short(error) });
      log(`${name} FAILED: ${short(error)}`);
      return null;
    }
  };

  const mixIp = await step('source IP seen through the mixnet', () => echoIp(fetchFn, (f) => flows.push(f)));
  const status = await step('BSC testnet status', wallet.status);
  await step('opBNB testnet status', wallet.opbnbStatus);
  const writes = ['wrap tBNB into WBNB (contract call)', 'send WBNB (BEP-20 transfer)', 'send tBNB (transfer)'];
  if (status?.funded) {
    await step(writes[0], wallet.wrap);
    await step(writes[1], () => wallet.transferToken(recipient));
    await step(writes[2], () => wallet.transferBnb(recipient));
  } else {
    for (const name of writes) steps.push({ name, ok: false, skipped: 'no test BNB on this address' });
    log('writes skipped: no test BNB on this address');
  }

  const session = { startedAt, environment, mixIp, steps: [...steps], flows: flows.slice() };
  let anchor = null;
  if (status?.funded) {
    const value = digest(session);
    const sent = await step('anchor the session digest on BSC testnet', () => wallet.anchor(value));
    if (sent) anchor = { digest: value, ...sent };
  }
  const receipt = await signReceipt({ wallet: account.address, session, anchor }, account);
  return { receipt, steps, anchor };
}
