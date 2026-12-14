#!/usr/bin/env node
/**
 * Write one TSV per AMRnet collection, from what the download stage already
 * fetched.
 *
 * This runs the pipeline's own stages — harmonise, then catalogue — so a TSV
 * here is what the publish stage would load, not a separate reading of the
 * download. Nothing is written to MongoDB: the point is a file a curator can
 * open before anything is published.
 *
 * Usage:
 *   node --env-file=.env scripts/export-tsv.js [--only a,b] [--limit N] [--out DIR]
 *
 * `--only` names databases (senterica, ecoli) or Pathogenwatch collections
 * (kpneumo, saureus, strepneumo, styphi, ngono); the default is every one
 * whose download is on disk. `--limit` reads at most N rows, for a quick look.
 *
 * A whole database is harmonised in memory, because duplicate detection
 * compares every row against every other. senterica is ~830k rows and wants
 * several GB; use --limit on a small machine.
 */

import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';

import { catalogue } from '../engine/catalogue/index.js';
import { downloadedTargets, hasDownload, readDownload } from '../engine/download/artifact.js';
import { harmonise } from '../engine/harmonise/index.js';

const DEFAULT_OUT = path.join(process.cwd(), 'data', 'exports');

function parseArgs(argv) {
  const options = { only: null, limit: null, out: DEFAULT_OUT };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--only') options.only = argv[++i].split(',').map(name => name.trim());
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else if (arg === '--out') options.out = path.resolve(argv[++i]);
    else throw new Error(`unknown argument '${arg}'`);
  }
  return options;
}

const stamp = () => new Date().toISOString();
const log = message => console.log(`${stamp()} ${message}`);
const count = n => n.toLocaleString('en-GB');

/**
 * Escape one cell.
 *
 * A tab or a newline inside a value would silently add a column or a row, so
 * they become spaces rather than being quoted: a TSV has no quoting rule every
 * reader agrees on, and these fields are metadata, not prose.
 */
function cell(value) {
  if (value == null) return '';
  const text = Array.isArray(value) ? value.join('; ') : String(value);
  return text.replace(/[\t\r\n]+/g, ' ');
}

/** Every column any row uses, in the order the rows introduce them. */
function headerFor(rows) {
  const header = [];
  const seen = new Set();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (seen.has(key)) continue;
      seen.add(key);
      header.push(key);
    }
  }
  return header;
}

/**
 * Write the rows as a TSV.
 *
 * Waits for the stream to drain. Without that, writing a collection of this
 * size buffers the whole file in memory on top of the rows themselves, which
 * is what killed the first run over senterica.
 */
async function writeTsv(file, rows) {
  const header = headerFor(rows);
  const out = fs.createWriteStream(file);
  const failed = once(out, 'error').then(([error]) => {
    throw error;
  });

  const push = async line => {
    if (!out.write(line)) await Promise.race([once(out, 'drain'), failed]);
  };

  await push(`${header.join('\t')}\n`);
  for (const row of rows) {
    await push(`${header.map(key => cell(row[key])).join('\t')}\n`);
  }

  out.end();
  await Promise.race([once(out, 'finish'), failed]);
  return { rows: rows.length, columns: header.length };
}

async function exportTarget(target, options) {
  if (!hasDownload(target)) {
    log(`${target}: no download on disk, skipping`);
    return [];
  }

  log(`${target}: reading the download`);
  const { rows } = await readDownload(target, { limit: options.limit, onProgress: message => log(message) });

  const { rows: harmonised, report } = harmonise(rows, { organism: target });
  log(`${target}: harmonised, ${count(report.included ?? 0)} rows the dashboard includes`);

  const { collections } = catalogue(harmonised, { database: target });

  fs.mkdirSync(options.out, { recursive: true });
  const written = [];
  for (const [name, bucket] of Object.entries(collections)) {
    if (bucket.rows.length === 0) {
      log(`${target}: ${name} is empty, no file written`);
      continue;
    }
    const out = path.join(options.out, `${name}.tsv`);
    const result = await writeTsv(out, bucket.rows);
    log(`${target}: ${name} -> ${count(result.rows)} rows, ${result.columns} columns, ${out}`);
    written.push({ collection: name, file: out, ...result, included: bucket.included, excluded: bucket.excluded });
  }
  return written;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const targets = options.only ?? downloadedTargets();
  if (targets.length === 0) {
    log('nothing to export: no download found under data/downloads');
    return;
  }

  log(`exporting ${targets.join(', ')}`);
  const written = [];
  for (const target of targets) {
    written.push(...(await exportTarget(target, options)));
  }

  log('');
  log(`wrote ${written.length} file(s) to ${options.out}`);
  for (const entry of written) {
    log(`  ${entry.collection.padEnd(22)} ${count(entry.rows).padStart(9)} rows  (${count(entry.included)} included)`);
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
