// Bundles the page into dist/. No files are fetched from anywhere.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
await esbuild.build({ entryPoints: ['web/app.js', 'web/baseline.js'], bundle: true, splitting: true, format: 'esm', platform: 'browser', outdir: 'dist', logLevel: 'warning', legalComments: 'linked' });
for (const file of ['index.html', 'baseline.html', 'style.css']) cpSync(`web/${file}`, `dist/${file}`);
console.log('built dist/');
