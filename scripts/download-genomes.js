#!/usr/bin/env node
/**
 * Download every genome AMRnet publishes, resumably.
 *
 * The download is the long pole of a release: Enterobase's two databases run
 * to hundreds of thousands of strains and Pathogenwatch is one request per
 * genome. A run that has to start over because the laptop slept, or because
 * one request failed at three in the morning, is a run that never finishes.
 * So nothing is held in memory and nothing is redone: each page or batch is
 * appended to a JSONL file and a checkpoint is written beside it, and a second
 * invocation picks up from that checkpoint.
 *
 * Usage::
 *
 *     node --env-file=.env scripts/download-genomes.js --out data/downloads
 *     node --env-file=.env scripts/download-genomes.js --only kpneumo --limit 200
 *     node --env-file=.env scripts/download-genomes.js --restart --only ecoli
 *
 * Credentials come from the environment, never from a file in the repository:
 * ENTEROBASE_ECOLI_API_TOKEN, ENTEROBASE_API_TOKEN, PATHOGENWATCH_API_KEY.
 * A missing one stops that target and names the variable, and the other
 * targets still run.
 */

import { createReadStream } from 'node:fs';
import { appendFile, mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';

import { ENTEROBASE_PAGE_SIZE } from '../engine/download/config.js';
import { fetchStrainData } from '../engine/download/enterobase.js';
import { fetchGenomeIds, fetchGenomes } from '../engine/download/pathogenwatch.js';
import { CURRENT } from '../config/dataVersion.js';

/**
 * What can be downloaded, and from where.
 *
 * The Enterobase targets are databases, not AMRnet collections: `ecoli` is
 * split into ecoli, decoli and shigella+EIEC downstream, and `senterica` into
 * senterica and iNTS. Splitting is harmonisation's job, not the download's.
 */
const TARGETS = {
  ecoli: { source: 'enterobase', database: 'ecoli' },
  senterica: { source: 'enterobase', database: 'senterica' },
  kpneumo: { source: 'pathogenwatch', organism: 'kpneumo' },
  saureus: { source: 'pathogenwatch', organism: 'saureus' },
  strepneumo: { source: 'pathogenwatch', organism: 'strepneumo' },
  styphi: { source: 'pathogenwatch', organism: 'styphi' },
  ngono: { source: 'pathogenwatch', organism: 'ngono' },
};

/**
 * What runs when nobody says otherwise.
 *
 * styphi and ngono are left out on purpose: their curators maintain those two
 * upstream by hand, and a bulk download would overwrite that work. Name them
 * with --only to download them anyway.
 */
const DEFAULT_TARGETS = ['ecoli', 'senterica', 'kpneumo', 'saureus', 'strepneumo'];

/**
 * Parse the command line.
 *
 * @param {string[]} argv Arguments after the script name.
 * @returns {object} Options.
 */
function parseArgs(argv) {
  const options = { out: 'data/downloads', only: null, limit: null, restart: false, concurrency: 10 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--restart') options.restart = true;
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--only') options.only = argv[++i].split(',').map(name => name.trim());
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else if (arg === '--concurrency') options.concurrency = Number(argv[++i]);
    else throw new Error(`unknown argument '${arg}'`);
  }
  if (options.only) {
    const unknown = options.only.filter(name => !TARGETS[name]);
    if (unknown.length) {
      throw new Error(`unknown target(s): ${unknown.join(', ')}. Known: ${Object.keys(TARGETS).join(', ')}`);
    }
  }
  return options;
}

/** Timestamped line on stdout, flushed as it is written. */
function log(message) {
  process.stdout.write(`${new Date().toISOString()} ${message}\n`);
}

/**
 * Read a target's checkpoint, or an empty one.
 *
 * @param {string} dir Target directory.
 * @returns {Promise<object>} The checkpoint.
 */
async function readState(dir) {
  try {
    return JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Write a target's checkpoint.
 *
 * Written whole on every batch. The file is small and rewriting it is cheaper
 * than reasoning about a partially updated one after a crash.
 *
 * @param {string} dir Target directory.
 * @param {object} state The checkpoint.
 * @returns {Promise<void>} Nothing.
 */
async function writeState(dir, state) {
  await writeFile(path.join(dir, 'state.json'), `${JSON.stringify(state, null, 2)}\n`);
}

/**
 * Truncate a JSONL file to its last complete line.
 *
 * @param {string} file Path to the JSONL file.
 * @returns {Promise<number>} Lines kept.
 */
async function truncateToWholeLines(file) {
  let size;
  try {
    ({ size } = await stat(file));
  } catch {
    return 0;
  }
  let lines = 0;
  let lastNewlineEnd = 0;
  let offset = 0;
  const stream = createReadStream(file);
  for await (const chunk of stream) {
    for (let i = 0; i < chunk.length; i += 1) {
      offset += 1;
      if (chunk[i] === 0x0a) {
        lines += 1;
        lastNewlineEnd = offset;
      }
    }
  }
  if (lastNewlineEnd !== size) {
    const handle = await open(file, 'r+');
    await handle.truncate(lastNewlineEnd);
    await handle.close();
  }
  return lines;
}

/**
 * The genome uuids already written, read back from the rows file.
 *
 * Reading the rows rather than a sidecar list means the two cannot drift: a
 * uuid counts as done when its record is actually on disk.
 *
 * @param {string} file Path to the rows file.
 * @returns {Promise<Set<string>>} Uuids present.
 */
async function uuidsOnDisk(file) {
  const done = new Set();
  try {
    await stat(file);
  } catch {
    return done;
  }
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    try {
      const uuid = JSON.parse(line)?.uuid;
      if (uuid) done.add(uuid);
    } catch {
      // A line that will not parse is a line that was never finished; the
      // truncation pass above removes it, so this is belt and braces.
    }
  }
  return done;
}

/**
 * Download an Enterobase database, resuming from the last page.
 *
 * @param {string} name Target name.
 * @param {object} target Target config.
 * @param {string} dir Target directory.
 * @param {object} options CLI options.
 * @returns {Promise<object>} A report.
 */
async function downloadEnterobase(name, target, dir, options) {
  const rowsFile = path.join(dir, 'rows.jsonl');
  const state = options.restart ? {} : await readState(dir);

  if (state.done) {
    log(`${name}: already complete, ${state.fetched} strains. --restart to download again.`);
    return { ...state, skipped: true };
  }

  const kept = options.restart ? 0 : await truncateToWholeLines(rowsFile);
  if (options.restart) {
    await writeFile(rowsFile, '');
  }
  let fetched = state.nextUrl ? kept : 0;
  if (!state.nextUrl && kept > 0) {
    // Rows on disk with no checkpoint to continue from: the file cannot be
    // trusted to line up with a page boundary, so it starts again rather than
    // risk a gap nobody would notice until the counts were wrong.
    log(`${name}: ${kept} rows on disk but no checkpoint; starting the download again.`);
    await writeFile(rowsFile, '');
    fetched = 0;
  }
  if (fetched) log(`${name}: resuming at ${fetched} strains.`);

  const startedAt = state.startedAt ?? new Date().toISOString();
  let pages = state.pages ?? 0;
  let nextUrl = state.nextUrl ?? null;

  const { report } = await fetchStrainData(target.database, {
    startUrl: state.nextUrl,
    maxRecords: options.limit,
    // A small --limit is for a smoke test, and asking for ten strains should
    // not download five thousand of them to get there.
    pageSize: options.limit && options.limit < ENTEROBASE_PAGE_SIZE ? options.limit : undefined,
    onBatch: async (rows, meta) => {
      await appendFile(rowsFile, `${rows.map(row => JSON.stringify(row)).join('\n')}\n`);
      pages += 1;
      fetched += rows.length;
      nextUrl = meta.next;
      await writeState(dir, {
        target: name,
        source: 'enterobase',
        database: target.database,
        startedAt,
        updatedAt: new Date().toISOString(),
        nextUrl: meta.next,
        pages,
        fetched,
        done: false,
      });
      log(`${name}: ${fetched} strains (page ${pages})`);
    },
  });

  const final = {
    target: name,
    source: 'enterobase',
    database: target.database,
    startedAt,
    updatedAt: new Date().toISOString(),
    // A run stopped by --limit keeps its place, so the next invocation carries
    // on instead of starting the database again.
    nextUrl: report.truncated ? nextUrl : null,
    pages,
    fetched,
    truncated: report.truncated,
    done: !report.truncated,
  };
  await writeState(dir, final);
  return final;
}

/**
 * Download a Pathogenwatch organism, skipping genomes already on disk.
 *
 * @param {string} name Target name.
 * @param {object} target Target config.
 * @param {string} dir Target directory.
 * @param {object} options CLI options.
 * @returns {Promise<object>} A report.
 */
async function downloadPathogenwatch(name, target, dir, options) {
  const rowsFile = path.join(dir, 'rows.jsonl');
  const idsFile = path.join(dir, 'ids.json');
  const state = options.restart ? {} : await readState(dir);

  if (state.done) {
    log(`${name}: already complete, ${state.fetched} genomes. --restart to download again.`);
    return { ...state, skipped: true };
  }

  if (options.restart) {
    await writeFile(rowsFile, '');
  } else {
    await truncateToWholeLines(rowsFile);
  }

  // The uuid list is cached: it is one search over the whole organism, and
  // repeating it on every resume would be both slow and a different list.
  let uuids;
  if (!options.restart) {
    try {
      uuids = JSON.parse(await readFile(idsFile, 'utf8'));
      log(`${name}: ${uuids.length} genome ids from the cached list.`);
    } catch {
      uuids = null;
    }
  }
  if (!uuids) {
    log(`${name}: listing genome ids...`);
    uuids = await fetchGenomeIds(target.organism, {
      onProgress: (got, total) => log(`${name}: listed ${got}/${total ?? '?'} ids`),
    });
    await writeFile(idsFile, `${JSON.stringify(uuids)}\n`);
    log(`${name}: ${uuids.length} genome ids listed.`);
  }

  const alreadyHave = options.restart ? new Set() : await uuidsOnDisk(rowsFile);
  let todo = uuids.filter(uuid => !alreadyHave.has(uuid));
  if (options.limit) todo = todo.slice(0, Math.max(0, options.limit - alreadyHave.size));

  if (alreadyHave.size) log(`${name}: ${alreadyHave.size} already downloaded, ${todo.length} to go.`);

  const startedAt = state.startedAt ?? new Date().toISOString();
  let fetched = alreadyHave.size;

  if (todo.length) {
    await fetchGenomes(target.organism, {
      uuids: todo,
      concurrency: options.concurrency,
      onBatch: async genomes => {
        await appendFile(rowsFile, `${genomes.map(genome => JSON.stringify(genome)).join('\n')}\n`);
        fetched += genomes.length;
        await writeState(dir, {
          target: name,
          source: 'pathogenwatch',
          organism: target.organism,
          startedAt,
          updatedAt: new Date().toISOString(),
          listed: uuids.length,
          fetched,
          done: false,
        });
        if (fetched % 500 < options.concurrency) log(`${name}: ${fetched}/${uuids.length} genomes`);
      },
    });
  }

  const final = {
    target: name,
    source: 'pathogenwatch',
    organism: target.organism,
    startedAt,
    updatedAt: new Date().toISOString(),
    listed: uuids.length,
    fetched,
    done: !options.limit && fetched >= uuids.length,
  };
  await writeState(dir, final);
  return final;
}

/** Run the download. */
async function main() {
  const options = parseArgs(process.argv.slice(2));
  const names = options.only ?? DEFAULT_TARGETS;
  const outRoot = path.resolve(options.out);
  await mkdir(outRoot, { recursive: true });

  log(`downloading ${names.join(', ')} into ${outRoot} (data version ${CURRENT})`);

  const reports = [];
  for (const name of names) {
    const target = TARGETS[name];
    const dir = path.join(outRoot, name);
    await mkdir(dir, { recursive: true });
    const started = Date.now();
    try {
      const report =
        target.source === 'enterobase'
          ? await downloadEnterobase(name, target, dir, options)
          : await downloadPathogenwatch(name, target, dir, options);
      reports.push({ ...report, seconds: Math.round((Date.now() - started) / 1000) });
      log(`${name}: finished with ${report.fetched} records in ${Math.round((Date.now() - started) / 1000)}s`);
    } catch (error) {
      // One target's failure does not take the others down: a missing
      // Pathogenwatch key should not stop Enterobase downloading overnight.
      log(`${name}: FAILED ${error.message}`);
      reports.push({ target: name, source: target.source, failed: error.message });
    }
  }

  const manifest = {
    dataVersion: CURRENT,
    finishedAt: new Date().toISOString(),
    targets: reports,
  };
  // Named after what this invocation downloaded, so three processes sharing
  // one output tree do not overwrite each other's record of the run.
  const manifestName = options.only ? `manifest-${names.join('-')}.json` : 'manifest.json';
  await writeFile(path.join(outRoot, manifestName), `${JSON.stringify(manifest, null, 2)}\n`);

  const failed = reports.filter(report => report.failed);
  log(`done. ${reports.length - failed.length}/${reports.length} targets succeeded.`);
  if (failed.length) process.exitCode = 1;
}

main().catch(error => {
  log(`fatal: ${error.message}`);
  process.exitCode = 1;
});
