#!/usr/bin/env node
/**
 * Show what the catalogue stage would make of a download already on disk.
 *
 * A full artifact build re-downloads the whole database, which is an hour for
 * ecoli. When the question is "did the split come out right", that hour buys
 * nothing: the rows are already in ``data/downloads/<database>/rows.jsonl``,
 * and stages 3 and 4 are pure. This runs those two over them and prints what
 * each collection would hold, in about two minutes.
 *
 * It is also how the side data is checked. ``readDownload`` attaches the
 * HierCC, the Pathovar, the AMR calls and the antigens, and prints how many
 * rows each one reached — so a missing ``pathovar.jsonl`` shows up here as a
 * line saying so and an empty ``decoli``, rather than as a surprise in a
 * published collection.
 *
 * Usage::
 *
 *     node scripts/check-split.js              # ecoli
 *     node scripts/check-split.js senterica
 *
 * Nothing is written and no database is touched.
 */

import { readDownload } from '../engine/download/artifact.js';
import { harmonise } from '../engine/harmonise/index.js';
import { catalogue } from '../engine/catalogue/index.js';

try {
  await import('dotenv/config');
} catch {
  // Not needed: this reads files and talks to nothing.
}

const target = process.argv[2] ?? 'ecoli';
const log = message => console.log(`${new Date().toISOString()} ${message}`);
const n = value => (value === null || value === undefined ? '?' : Number(value).toLocaleString('en-GB'));

const { rows, clustered } = await readDownload(target, { onProgress: log });
log(`clustering on ${n(clustered)}`);

const withPathovar = rows.filter(row => typeof row.pathovar === 'string' && row.pathovar !== '').length;
log(`rows carrying a pathovar: ${n(withPathovar)}`);

const { rows: cleaned } = await harmonise(rows, { organism: target });
log(`harmonised: ${n(cleaned.length)}`);

const { collections, report } = await catalogue(cleaned, { database: target });

console.log('');
console.log('collection      rows   included   excluded  withLineage');
for (const [name, bucket] of Object.entries(collections)) {
  const line = report.collections.find(entry => entry.collection === name) ?? {};
  console.log(
    `${name.padEnd(10)} ${n(bucket.rows.length).padStart(9)} ${n(bucket.included).padStart(10)} ` +
      `${n(bucket.excluded).padStart(10)} ${n(line.withLineage).padStart(12)}`,
  );
}
