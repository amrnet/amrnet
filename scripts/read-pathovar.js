#!/usr/bin/env node
/**
 * Turn an Enterobase strain export into the Pathovar the pipeline reads.
 *
 * The Pathovar decides the decoli collection and the EIEC half of shige, and
 * no documented API endpoint serves it. Export it from the Enterobase web
 * interface instead — Data > Save to Local File, with the Phylotypes panel
 * showing — and point this at the file. It writes pathovar.jsonl beside the
 * download, which readDownload then attaches to the strains.
 *
 * Usage:
 *   node scripts/read-pathovar.js <export-file> [--target ecoli]
 *
 * The export must carry a strain identity column (Uberstrain or
 * Strain_barcode) and a Pathovar column. If it has no Pathovar, the
 * Phylotypes panel was not showing when it was saved.
 */

import fs from 'node:fs';
import path from 'node:path';

import { DOWNLOAD_DIR } from '../engine/download/artifact.js';
import { readPathovarExport } from '../engine/download/pathovar.js';

const log = message => console.log(`${new Date().toISOString()} ${message}`);
const count = n => Number(n).toLocaleString('en-GB');

function parseArgs(argv) {
  const options = { file: null, target: 'ecoli' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--target') options.target = argv[++i];
    else if (!options.file) options.file = arg;
    else throw new Error(`unexpected argument '${arg}'`);
  }
  if (!options.file) throw new Error('give the export file: scripts/read-pathovar.js <export-file>');
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  const { pathovars, rows, blank, undetermined } = await readPathovarExport(options.file, { onProgress: log });
  log(
    `${count(rows)} rows, ${count(pathovars.size)} typed, ` +
      `${count(undetermined)} not determined (ND), ${count(blank)} blank`,
  );
  if (rows > 0 && pathovars.size / rows < 0.5) {
    log('warning: under half the export is typed — decoli and the EIEC half of shige will be thin');
  }

  const out = path.join(DOWNLOAD_DIR, options.target, 'pathovar.jsonl');
  fs.mkdirSync(path.dirname(out), { recursive: true });

  const stream = fs.createWriteStream(out);
  for (const [barcode, pathovar] of pathovars) {
    stream.write(`${JSON.stringify({ barcode, pathovar })}\n`);
  }
  await new Promise((resolve, reject) => {
    stream.on('error', reject);
    stream.end(resolve);
  });

  log(`wrote ${out}`);

  // What the catalogue stage will make of it, so a bad export is obvious now
  // rather than after a full harmonise.
  const tally = new Map();
  for (const value of pathovars.values()) tally.set(value, (tally.get(value) ?? 0) + 1);
  const top = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  log('most common values:');
  for (const [value, n] of top) log(`  ${value.padEnd(32)} ${count(n).padStart(9)}`);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
