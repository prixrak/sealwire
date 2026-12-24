// Bundles the page into dist/. No files are fetched from anywhere.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { REPORT_CSS } from '../src/core/report-style.js';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
// STUB_TUNNEL is for tests only: it swaps the mixnet client for a canned one, into dist-test/.
const stub = process.env.STUB_TUNNEL;
const outdir = stub ? 'dist-test' : 'dist';
rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir);
await esbuild.build({ entryPoints: ['web/app.js', 'web/baseline.js'], bundle: true, splitting: true, format: 'esm', platform: 'browser', outdir, alias: stub ? { '@nymproject/mix-fetch': `./${stub}` } : {}, logLevel: 'warning', legalComments: 'linked' });
for (const file of ['index.html', 'baseline.html']) cpSync(`web/${file}`, `${outdir}/${file}`);
writeFileSync(`${outdir}/style.css`, REPORT_CSS + readFileSync('web/style.css', 'utf8'));
console.log(`built ${outdir}/`);
