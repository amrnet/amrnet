#!/usr/bin/env node
/**
 * Fetch Enterobase's AMRFinderPlus calls into the download directory.
 *
 *   node --env-file=.env scripts/fetch-amr.js ecoli
 *   node --env-file=.env scripts/fetch-amr.js senterica --limit 1000
 *
 * Writes data/downloads/<database>/amr.jsonl, which engine/download/artifact.js
 * joins onto the strains by assembly barcode. Without it every resistance
 * figure on the ecoli, decoli, shige, senterica and sentericaints dashboards
 * reads empty, because no other download carries AMR for these databases.
 *
 * The route is /api/v2.0/<database>/AMRdata. It is absent from Enterobase's
 * written documentation and appears only in the Swagger spec the API builds
 * from itself, which is why this went unnoticed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { downloadAmr, AMR_PAGE_SIZE } from '../engine/download/amr.js';
import { DOWNLOAD_DIR } from '../engine/download/artifact.js';

const log = message => console.log(`${new Date().toISOString()} ${message}`);

function parseArgs(argv) {
  const [database, ...rest] = argv;
  const options = { database, pageSize: AMR_PAGE_SIZE, limit: null };
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--limit') options.limit = Number(rest[i + 1]);
    else if (rest[i] === '--page-size') options.pageSize = Number(rest[i + 1]);
  }
  return options;
}

const { database, pageSize, limit } = parseArgs(process.argv.slice(2));
if (!database) {
  console.error('usage: node --env-file=.env scripts/fetch-amr.js <ecoli|senterica> [--limit N]');
  process.exit(1);
}

const file = path.join(DOWNLOAD_DIR, database, 'amr.jsonl');
log(`${database}: fetching AMR into ${file}`);

let last = 0;
const result = await downloadAmr(database, {
  file,
  pageSize,
  limit,
  onProgress: message => {
    // One line per 50,000, not per page: a hundred pages of progress is noise.
    const written = Number(message.match(/([\d,]+)\//)?.[1]?.replace(/,/g, '') ?? 0);
    if (written - last >= 50000 || last === 0) {
      last = written;
      log(`  ${message}`);
    }
  },
});

log(`${database}: done, ${result.written.toLocaleString('en-GB')} records written`);
log(`${database}: drug classes — ${result.classes.join(', ')}`);
log(`${database}: ${(fs.statSync(file).size / 1e6).toFixed(0)} MB on disk`);
