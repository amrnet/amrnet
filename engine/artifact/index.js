/**
 * The release artifact: what stages 1 to 4 hand over to stage 5.
 *
 * The engine already has a clean seam in it. Stages 1 to 4 read upstream and
 * decide things; only stage 5 writes to MongoDB. So the first four can run
 * anywhere — including as a scheduled job in another cloud — provided they
 * leave behind something a curator can review and stage 5 can load.
 *
 * That something is this artifact: one directory per run, holding the rows as
 * downloaded, the catalogued rows per collection, and a manifest with every
 * report the three stages produced. It is deliberately plain files:
 *
 *   manifest.json           what ran, what it found, and the digests below
 *   raw.ndjson.gz           stage 1 output, before any cleaning
 *   <collection>.ndjson.gz  stage 4 output, one file per AMRnet collection
 *
 * NDJSON because half a million rows should not have to be parsed as one JSON
 * document to be read a line at a time, and gzipped because these rows are
 * mostly repeated field names. Nothing here knows about any object store: the
 * caller writes to a directory and whatever runs the job copies it up. That
 * keeps this module testable against a temp dir, and keeps the cloud's name
 * out of the engine.
 *
 * The digests are of the uncompressed lines, so they describe the data rather
 * than the compression settings, and stage 5 can say that what it loaded is
 * what the curator approved.
 */

import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { catalogue } from '../catalogue/index.js';
import { countUpstream, download } from '../download/index.js';
import { harmonise } from '../harmonise/index.js';
import { resolveSource } from './sources.js';

/**
 * Manifest format version.
 *
 * Stage 5 refuses a manifest it does not understand rather than guessing at a
 * field that has moved, so this has to go up whenever the shape changes.
 */
export const MANIFEST_SCHEMA = 1;

/** The manifest's filename inside a run directory. */
export const MANIFEST_FILE = 'manifest.json';

/** The stage 1 output's filename inside a run directory. */
export const RAW_FILE = 'raw.ndjson.gz';

/**
 * A run id that sorts chronologically and is safe in a path.
 *
 * @param {Date} [now] Clock, for tests.
 * @returns {string} Run id, e.g. `2026-12-08T173045Z`.
 */
export function runIdFor(now = new Date()) {
  return now
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')
    .replaceAll(':', '');
}

/**
 * Write rows as gzipped NDJSON, hashing as they go.
 *
 * @param {object[]} rows Rows to write.
 * @param {string} file Absolute path to write to.
 * @returns {Promise<{file: string, rows: number, sha256: string}>} File entry for the manifest.
 */
async function writeNdjson(rows, file) {
  const hash = createHash('sha256');
  const lines = Readable.from(
    (function* emit() {
      for (const row of rows) {
        const line = `${JSON.stringify(row)}\n`;
        hash.update(line);
        yield line;
      }
    })(),
  );

  await pipeline(lines, createGzip(), createWriteStream(file));

  return { file: path.basename(file), rows: rows.length, sha256: hash.digest('hex') };
}

/**
 * Read a manifest, or nothing if there is not one there.
 *
 * Used for the previous run's manifest, which may legitimately be absent: the
 * first run of a source has no predecessor, and that is not an error.
 *
 * @param {string} file Path to a manifest.
 * @returns {Promise<object|null>} The manifest, or null.
 */
export async function readManifest(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Whether upstream looks unchanged since the previous run.
 *
 * This is a cheap guard, not a correctness guarantee, and it is honest about
 * which: an Enterobase count covers a whole database and comes back flagged
 * `approximate`, so equal counts there mean "probably nothing new" rather than
 * "definitely nothing new". The caller decides what to do with that.
 *
 * @param {object} upstream This run's countUpstream result.
 * @param {object|null} previous The previous run's manifest.
 * @returns {{unchanged: boolean, reason: string|null}} Verdict and why.
 */
export function compareUpstream(upstream, previous) {
  if (!previous) return { unchanged: false, reason: 'no previous run to compare against' };
  if (previous.skipped) {
    // A skipped run carries the count it compared against, so a chain of
    // skips still measures against the last real download.
    return compareUpstream(upstream, previous.comparedAgainst ?? null);
  }

  const before = previous.upstream?.upstreamCount ?? null;
  const now = upstream.upstreamCount ?? null;
  if (before === null || now === null) return { unchanged: false, reason: 'no count available on one side' };
  if (before !== now) return { unchanged: false, reason: `upstream count moved from ${before} to ${now}` };

  return {
    unchanged: true,
    reason: upstream.approximate
      ? `count unchanged at ${now}, but this source only reports an approximate total`
      : `count unchanged at ${now}`,
  };
}

/**
 * Run stages 1 to 4 for one source and write the artifact.
 *
 * @param {object} options Options.
 * @param {string} options.source Source key, from SOURCES.
 * @param {string} options.outDir Directory to write the run into. Created if absent.
 * @param {object|null} [options.previous] The previous run's manifest, for the unchanged check.
 * @param {string} [options.runId] Run id. Defaults to a UTC timestamp.
 * @param {boolean} [options.skipUnchanged] Stop before downloading when upstream looks unchanged.
 * @param {object} [options.stages] Stage overrides, for tests.
 * @param {Function} [options.onProgress] Called with a message while stage 1 runs.
 * @returns {Promise<object>} The manifest, already written to disk.
 */
export async function buildArtifact({
  source,
  outDir,
  previous = null,
  runId = runIdFor(),
  skipUnchanged = true,
  stages = {},
  onProgress = () => {},
} = {}) {
  if (!source) throw new Error('buildArtifact: a source is required');
  if (!outDir) throw new Error('buildArtifact: an outDir is required');

  const resolved = resolveSource(source);
  const run = {
    count: stages.countUpstream ?? countUpstream,
    pull: stages.download ?? download,
    clean: stages.harmonise ?? harmonise,
    split: stages.catalogue ?? catalogue,
  };

  await mkdir(outDir, { recursive: true });

  const startedAt = new Date().toISOString();
  const upstream = await run.count(resolved.organism);
  const comparison = compareUpstream(upstream, previous);

  const head = {
    schema: MANIFEST_SCHEMA,
    source: resolved.source,
    kind: resolved.kind,
    organism: resolved.organism,
    collections: resolved.collections,
    runId,
    startedAt,
    upstream,
  };

  if (skipUnchanged && comparison.unchanged) {
    // A skip is recorded, not silent. A curator looking at the history has to
    // be able to tell "nothing new upstream" from "the job never ran".
    const manifest = {
      ...head,
      finishedAt: new Date().toISOString(),
      skipped: true,
      skippedBecause: comparison.reason,
      comparedAgainst: previous,
    };
    await writeFile(path.join(outDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
  }

  const { rows: rawRows, report: downloadReport } = await run.pull(resolved.organism, { onProgress });
  const { rows: cleaned, report: harmoniseReport } = await run.clean(rawRows, { organism: resolved.organism });
  const { collections, report: catalogueReport } = await run.split(cleaned, { database: resolved.source });

  // The raw rows are written before anything else touches them, which is the
  // whole point of harmonise copying its input: an exclusion stays an auditable
  // decision rather than data nobody can get back.
  const raw = await writeNdjson(rawRows, path.join(outDir, RAW_FILE));

  const files = [];
  for (const collection of resolved.collections) {
    const bucket = collections[collection];
    if (!bucket) {
      throw new Error(`buildArtifact: the catalogue stage returned nothing for '${collection}'`);
    }
    const entry = await writeNdjson(bucket.rows, path.join(outDir, `${collection}.ndjson.gz`));
    files.push({ collection, ...entry, included: bucket.included, excluded: bucket.excluded });
  }

  const manifest = {
    ...head,
    finishedAt: new Date().toISOString(),
    skipped: false,
    unchangedCheck: comparison,
    raw,
    files,
    reports: { download: downloadReport, harmonise: harmoniseReport, catalogue: catalogueReport },
  };

  await writeFile(path.join(outDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export { resolveSource, SOURCES, PATHOGENWATCH_SOURCES, ENTEROBASE_SOURCES } from './sources.js';
