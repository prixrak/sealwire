// The session receipt: what was sent, over which route, signed by the wallet key.
import { keccak256, recoverMessageAddress, toBytes } from 'viem';

// Deterministic JSON (sorted keys), so anyone can recompute the digest.
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const digest = (value) => keccak256(toBytes(canonical(value)));

export async function signReceipt(body, account) {
  return { body, signer: account.address, signature: await account.signMessage({ message: { raw: digest(body) } }) };
}

export async function verifyReceipt(receipt) {
  const problems = [];
  try {
    const recovered = await recoverMessageAddress({ message: { raw: digest(receipt.body) }, signature: receipt.signature });
    if (recovered !== receipt.signer) problems.push('signature does not match the signer');
    if (receipt.body.wallet !== receipt.signer) problems.push('signer is not the wallet of the session');
    const anchor = receipt.body.anchor;
    if (anchor && anchor.digest !== digest(receipt.body.session)) problems.push('the anchored digest does not match the session');
  } catch (error) {
    problems.push(`not a receipt: ${error.message.split('\n')[0]}`);
  }
  return { ok: problems.length === 0, problems };
}
