#!/usr/bin/env node
/**
 * Fetch the Enterobase HierCC for strains already downloaded.
 *
 * ``scripts/download-genomes.js`` wrote 1,308,105 strains to
 * ``data/downloads/<database>/rows.jsonl`` before anything knew the
 * clustering was a separate request. Two collections are cut by it — senterica
 * is HC2850 = 2 and shige labels lineages by HC400 — so without it the
 * senterica collection is empty and most Salmonella strains land nowhere.
 *
 * This reads those rows, asks Enterobase for the clustering of every distinct
 * cgMLST ST among them, and writes one line per ST to
 * ``data/downloads/<database>/hiercc.jsonl``. It is resumable: the STs already
 * in that file are not asked for again, so an interrupted run continues where
 * it stopped rather than starting over.
 *
 * Usage::
 *
 *     node scripts/fetch-hiercc.js --only senterica
 *     node scripts/fetch-hiercc.js --only ecoli --limit 5000
 *     node scripts/fetch-hiercc.js --pause 2000    # gentler still
 *     node scripts/fetch-hiercc.js                 # both databases
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

import {
  HIERCC_BATCH,
  HIERCC_PAUSE_MS,
  HIERCC_SCHEME,
  cgmlstSt,
  hierccBatches,
  hierccUrl,
  readHierCC,
} from '../engine/download/hiercc.js';
import { enterobaseToken } from '../engine/download/config.js';
import { fetchJson } from '../engine/download/http.js';

const DATABASES = Object.keys(HIERCC_SCHEME);
const OUT_ROOT = path.join(process.cwd(), 'data', 'downloads');

/**
 * Read the command line.
 *
 * @param {string[]} argv Arguments after the script name.
 * @returns {{only: string[], limit: number|null, batchSize: number}} Options.
 */
function parseArgs(argv) {
  const options = { only: DATABASES, limit: null, batchSize: HIERCC_BATCH, pauseMs: HIERCC_PAUSE_MS };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--only') options.only = String(argv[(i += 1)]).split(',');
    else if (arg === '--limit') options.limit = Number(argv[(i += 1)]);
    else if (arg === '--batch') options.batchSize = Number(argv[(i += 1)]);
    else if (arg === '--pause') options.pauseMs = Number(argv[(i += 1)]);
    else throw new Error(`fetch-hiercc: unknown argument '${arg}'`);
  }
  for (const database of options.only) {
    if (!HIERCC_SCHEME[database]) throw new Error(`fetch-hiercc: unknown database '${database}'`);
  }
  return options;
}

const log = (...parts) => console.log(new Date().toISOString(), ...parts);

/**
 * Every distinct cgMLST ST among the downloaded strains.
 *
 * Streams the file: 828,353 Salmonella rows do not fit in memory as objects,
 * but their 710,850 ST ids do.
 *
 * @param {string} database Enterobase database name.
 * @param {number|null} limit Stop after this many rows, for a quick check.
 * @returns {Promise<{ids: Set<string>, rows: number, withoutSt: number}>} The STs.
 */
async function stsInDownload(database, limit) {
  const file = path.join(OUT_ROOT, database, 'rows.jsonl');
  if (!fs.existsSync(file)) throw new Error(`fetch-hiercc: no download at ${file}`);

  const ids = new Set();
  let rows = 0;
  let withoutSt = 0;

  const stream = readline.createInterface({ input: fs.createReadStream(file) });
  for await (const line of stream) {
    if (limit && rows >= limit) break;
    let strain;
    try {
      strain = JSON.parse(line);
    } catch {
      continue;
    }
    rows += 1;
    const id = cgmlstSt(strain, database);
    if (id === null) withoutSt += 1;
    else ids.add(id);
  }
  stream.close();

  return { ids, rows, withoutSt };
}

/**
 * The STs a previous run already wrote.
 *
 * @param {string} file Path to hiercc.jsonl.
 * @returns {Set<string>} ST ids already fetched.
 */
function alreadyFetched(file) {
  const done = new Set();
  if (!fs.existsSync(file)) return done;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (line.trim() === '') continue;
    try {
      const { st } = JSON.parse(line);
      if (st != null) done.add(String(st));
    } catch {
      // A half-written last line from an interrupted run: it is simply
      // fetched again, which is why this file is append-only and keyed.
    }
  }
  return done;
}

/**
 * Fetch and append the clustering for one database.
 *
 * @param {string} database Enterobase database name.
 * @param {object} options Parsed command line.
 * @returns {Promise<void>} When the database is done.
 */
async function run(database, options) {
  const scheme = HIERCC_SCHEME[database];
  const dir = path.join(OUT_ROOT, database);
  const file = path.join(dir, 'hiercc.jsonl');

  log(`${database}: reading ${scheme} STs out of the download`);
  const { ids, rows, withoutSt } = await stsInDownload(database, options.limit);
  const done = alreadyFetched(file);
  const todo = [...ids].filter(id => !done.has(id));

  log(
    `${database}: ${rows.toLocaleString('en-GB')} rows, ${ids.size.toLocaleString('en-GB')} distinct STs` +
      `, ${withoutSt.toLocaleString('en-GB')} without one, ${done.size.toLocaleString('en-GB')} already fetched` +
      `, ${todo.length.toLocaleString('en-GB')} to go`,
  );
  if (todo.length === 0) return;

  fs.mkdirSync(dir, { recursive: true });
  const out = fs.createWriteStream(file, { flags: 'a' });
  const headers = {
    Accept: 'application/json',
    Authorization: `Basic ${Buffer.from(`${enterobaseToken(database)}:`).toString('base64')}`,
  };

  let fetched = 0;
  let missing = 0;
  const started = Date.now();

  const batches = hierccBatches(todo, { batchSize: options.batchSize });
  let sent = 0;

  for (const [index, batch] of batches.entries()) {
    // Enterobase's API notes ask for a pause of one to two seconds.
    if (index > 0 && options.pauseMs > 0) {
      await new Promise(resolve => setTimeout(resolve, options.pauseMs));
    }
    const data = await fetchJson(hierccUrl(database, scheme, batch), { headers });

    const seen = new Set();
    for (const st of data?.STs ?? []) {
      const id = st?.ST_id == null ? null : String(st.ST_id);
      if (id === null) continue;
      const read = readHierCC(st);
      if (read === null) continue;
      seen.add(id);
      out.write(`${JSON.stringify({ st: id, levels: read.levels, linCode: read.linCode })}\n`);
    }

    fetched += seen.size;
    missing += batch.length - seen.size;
    sent += batch.length;

    const done = sent;
    const rate = done / ((Date.now() - started) / 60000);
    log(
      `${database}: ${done.toLocaleString('en-GB')}/${todo.length.toLocaleString('en-GB')} STs` +
        ` (${Math.round(rate).toLocaleString('en-GB')}/min, ${missing.toLocaleString('en-GB')} with no clustering)`,
    );
  }

  await new Promise(resolve => out.end(resolve));
  log(`${database}: done, ${fetched.toLocaleString('en-GB')} STs written to ${file}`);
}

const options = parseArgs(process.argv.slice(2));
for (const database of options.only) {
  await run(database, options);
}
