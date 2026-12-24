// Turns a live browser run (evidence/browser/) into the recording the page can replay.
import { readFileSync, writeFileSync } from 'node:fs';
import { toHtml, toMarkdown } from '../src/core/report.js';
import { verifyReceipt } from '../src/core/receipt.js';

const read = (name) => JSON.parse(readFileSync(`evidence/browser/${name}.json`, 'utf8'));
const [report, receipt, session] = [read('report'), read('receipt'), read('session')];
const { ok, problems } = await verifyReceipt(receipt);
if (!ok) throw new Error(`the receipt does not verify: ${problems.join('; ')}`);
writeFileSync('web/recorded.json', `${JSON.stringify({ report: { ...report, markdown: toMarkdown(report), html: toHtml(report) }, receipt, log: session.log })}\n`);
console.log(`web/recorded.json written from the run of ${report.generatedAt}`);
