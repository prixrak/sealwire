// Offline check of a session receipt: node scripts/verify-receipt.mjs receipt.json
import { readFileSync } from 'node:fs';
import { verifyReceipt } from '../src/core/receipt.js';

const receipt = JSON.parse(readFileSync(process.argv[2] ?? 'receipt.json', 'utf8'));
const { ok, problems } = await verifyReceipt(receipt);
console.log(ok ? `VALID: signed by ${receipt.signer}` : `INVALID: ${problems.join('; ')}`);
process.exit(ok ? 0 : 1);
