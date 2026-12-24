// Rebuilds report.html and report.md from a report.json: node scripts/render.mjs <folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { toHtml, toMarkdown } from '../src/core/report.js';

const dir = process.argv[2] ?? '.';
const report = JSON.parse(readFileSync(`${dir}/report.json`, 'utf8'));
writeFileSync(`${dir}/report.html`, toHtml(report));
writeFileSync(`${dir}/report.md`, toMarkdown(report));
