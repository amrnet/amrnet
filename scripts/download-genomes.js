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
import { fetchGenomeSummaries, fetchGenomes } from '../engine/download/pathogenwatch.js';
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
  // The search rows, not just the uuids: they carry the project each genome
  // belongs to, which the genome details endpoint does not report and which
  // decides what gets published.
  const searchFile = path.join(dir, 'search.json');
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

  // The search is cached: it is one pass over the whole organism, and
  // repeating it on every resume would be both slow and a different list.
  let summaries;
  if (!options.restart) {
    try {
      summaries = JSON.parse(await readFile(searchFile, 'utf8'));
      log(`${name}: ${summaries.length} genomes from the cached search.`);
    } catch {
      summaries = null;
    }
  }
  if (!summaries) {
    log(`${name}: listing genomes...`);
    const search = await fetchGenomeSummaries(target.organism, {
      onProgress: (got, total) => log(`${name}: listed ${got}/${total ?? '?'}`),
    });
    summaries = search.summaries;
    await writeFile(searchFile, `${JSON.stringify(summaries)}\n`);
    log(`${name}: ${summaries.length} genomes listed, projects ${JSON.stringify(search.report.projects)}`);
  }

  const uuids = summaries;
  const alreadyHave = options.restart ? new Set() : await uuidsOnDisk(rowsFile);
  let todo = summaries.filter(summary => !alreadyHave.has(summary.uuid));
  if (options.limit) todo = todo.slice(0, Math.max(0, options.limit - alreadyHave.size));

  if (alreadyHave.size) log(`${name}: ${alreadyHave.size} already downloaded, ${todo.length} to go.`);

  const startedAt = state.startedAt ?? new Date().toISOString();
  let fetched = alreadyHave.size;

  if (todo.length) {
    await fetchGenomes(target.organism, {
      summaries: todo,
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

/**
 * How many times a target is attempted, and how long between attempts.
 *
 * The clients already retry a single request. This is for the other kind of
 * failure: on 8 December 2026 all four running downloads died within seconds
 * of each other, Enterobase and Pathogenwatch alike, because the machine lost
 * its network for a few minutes. Five retried requests do not outlast that,
 * and a resumable download that gives up on a blip is not resumable in any way
 * that helps overnight. Each attempt restarts from the checkpoint, so a retry
 * costs one page at most.
 */
const TARGET_ATTEMPTS = 8;
const TARGET_RETRY_MS = 60_000;

/**
 * Run a target, retrying from its checkpoint when it fails.
 *
 * @param {string} name Target name, for the log.
 * @param {Function} attempt Called with the attempt number.
 * @returns {Promise<object>} The target's report, or one carrying `failed`.
 */
async function withRetries(name, attempt) {
  let last = null;
  for (let i = 1; i <= TARGET_ATTEMPTS; i += 1) {
    try {
      return await attempt(i);
    } catch (error) {
      last = error;
      log(`${name}: ${error.message}`);
      if (i < TARGET_ATTEMPTS) {
        log(`${name}: waiting ${TARGET_RETRY_MS / 1000}s before attempt ${i + 1} of ${TARGET_ATTEMPTS}`);
        await new Promise(resolve => setTimeout(resolve, TARGET_RETRY_MS));
      }
    }
  }
  return { failed: last?.message ?? 'unknown failure' };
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
    const report = await withRetries(name, attempt => {
      if (attempt > 1) log(`${name}: attempt ${attempt}, resuming from the checkpoint`);
      return target.source === 'enterobase'
        ? downloadEnterobase(name, target, dir, { ...options, restart: options.restart && attempt === 1 })
        : downloadPathogenwatch(name, target, dir, { ...options, restart: options.restart && attempt === 1 });
    });
    if (report.failed) {
      // One target's failure does not take the others down: a missing
      // Pathogenwatch key should not stop Enterobase downloading overnight.
      log(`${name}: FAILED ${report.failed}`);
      reports.push({ target: name, source: target.source, failed: report.failed });
    } else {
      reports.push({ ...report, seconds: Math.round((Date.now() - started) / 1000) });
      log(`${name}: finished with ${report.fetched} records in ${Math.round((Date.now() - started) / 1000)}s`);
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
