/**
 * Reading a release artifact back, on the server that publishes it.
 *
 * The write side (engine/artifact/index.js) runs wherever the scheduled
 * pipeline runs and knows nothing about object stores. This is its mirror: it
 * reads the same directory layout, on the machine that owns the database, and
 * hands stage 5 rows it has checked rather than rows it merely found.
 *
 * The checking is the point. Between a curator approving a candidate and the
 * publish running, the rows travel through an object store, a sync and a disk.
 * Every file in the manifest carries a digest of its uncompressed lines, so a
 * truncated sync or a half-written file is caught here instead of becoming a
 * published release with genomes missing from it. `$out` is atomic; a wrong
 * input is still wrong atomically.
 *
 * The layout this expects, one directory per source:
 *
 *   <AMRNET_ARTIFACT_DIR>/<source>/manifest.json
 *   <AMRNET_ARTIFACT_DIR>/<source>/<collection>.ndjson.gz
 *
 * which is what infra/aws-etl/fetch-latest.sh leaves behind. How the files get
 * there is the operator's business; nothing here knows which cloud they came
 * from, and the same code runs against a directory a developer made by hand.
 */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { MANIFEST_FILE, MANIFEST_SCHEMA, readManifest } from './index.js';
import { sourceOf } from './sources.js';

/** Environment variable naming the directory artifacts are synced into. */
export const ARTIFACT_DIR_ENV = 'AMRNET_ARTIFACT_DIR';

/**
 * The configured artifact directory, or null when the server has none.
 *
 * Null is a normal state, not a fault: a deployment that has not adopted the
 * pipeline yet simply has no candidates, and the dashboard says so rather than
 * showing an error.
 *
 * @param {object} [env] Environment to read.
 * @returns {string|null} Absolute path, or null.
 */
export function artifactDir(env = process.env) {
  const configured = env[ARTIFACT_DIR_ENV];
  return configured ? path.resolve(configured) : null;
}

/**
 * The object-store key of the raw download a manifest came from.
 *
 * This is what `publish()` records as `artifact`, so a release in the history
 * points back at the exact bytes it was built from.
 *
 * @param {object} manifest A run manifest.
 * @returns {string} Key, relative to the bucket.
 */
export function artifactKey(manifest) {
  return `releases/${manifest.source}/${manifest.runId}/${manifest.raw.file}`;
}

/**
 * Read a source's manifest from the artifact directory.
 *
 * @param {string} dir Artifact directory.
 * @param {string} source Source key.
 * @returns {Promise<object|null>} The manifest, or null when there is none.
 */
export async function readSourceManifest(dir, source) {
  return readManifest(path.join(dir, source, MANIFEST_FILE));
}

/**
 * The candidate release for one collection, if there is a usable one.
 *
 * Returns null rather than throwing for every ordinary reason a collection has
 * no candidate: nothing synced yet, the last run found nothing new, the
 * manifest covers other collections. A manifest this version cannot read is
 * the exception — that is a deployment mistake and says so.
 *
 * @param {string} dir Artifact directory.
 * @param {string} collection AMRnet collection key.
 * @returns {Promise<object|null>} `{source, manifest, entry}`, or null.
 */
export async function candidateFor(dir, collection) {
  const source = sourceOf(collection);
  const manifest = await readSourceManifest(dir, source);
  if (!manifest) return null;

  if (manifest.schema !== MANIFEST_SCHEMA) {
    throw new Error(
      `candidateFor: ${source} manifest is schema ${manifest.schema}, and this server reads ${MANIFEST_SCHEMA}`,
    );
  }

  // A skipped run is a real, recorded outcome: upstream had nothing new. It is
  // not a candidate, and it must not look like one.
  if (manifest.skipped) return null;

  const entry = (manifest.files ?? []).find(file => file.collection === collection);
  if (!entry) return null;

  return { source, manifest, entry };
}

/**
 * Read a gzipped NDJSON file, checking it against the digest as it goes.
 *
 * Hashing and parsing happen in one pass: the alternative reads several
 * hundred megabytes twice to learn the same thing.
 *
 * @param {string} file Path to the file.
 * @param {string} expected Expected sha256 of the uncompressed lines.
 * @returns {Promise<object[]>} Parsed rows.
 */
async function readVerified(file, expected) {
  const hash = createHash('sha256');
  const rows = [];

  const input = createReadStream(file).pipe(createGunzip());
  const lines = createInterface({ input, crlfDelay: Infinity });

  for await (const line of lines) {
    if (line === '') continue;
    hash.update(`${line}\n`);
    rows.push(JSON.parse(line));
  }

  const actual = hash.digest('hex');
  if (actual !== expected) {
    throw new Error(
      `${path.basename(file)} does not match the manifest: expected ${expected.slice(0, 12)}…, got ${actual.slice(0, 12)}…`,
    );
  }

  return rows;
}

/**
 * Load a collection's catalogued rows, verified against the manifest.
 *
 * @param {string} dir Artifact directory.
 * @param {string} collection AMRnet collection key.
 * @returns {Promise<{source: string, manifest: object, entry: object, rows: object[], artifact: string}>} The release.
 */
export async function loadCandidate(dir, collection) {
  const candidate = await candidateFor(dir, collection);
  if (!candidate) {
    throw new Error(`loadCandidate: no candidate release for '${collection}'`);
  }

  const { source, manifest, entry } = candidate;
  const rows = await readVerified(path.join(dir, source, entry.file), entry.sha256);

  // The row count is in the manifest too, and disagreeing with it means the
  // manifest and the file describe different runs even though the digest
  // matched. Cheap to check, and the failure it catches is a confusing one.
  if (rows.length !== entry.rows) {
    throw new Error(`loadCandidate: ${entry.file} holds ${rows.length} rows, the manifest says ${entry.rows}`);
  }

  return { source, manifest, entry, rows, artifact: artifactKey(manifest) };
}

/**
 * What the curation page shows for a collection's pending update.
 *
 * Shaped for the dashboard rather than for the engine, and deliberately quiet:
 * a collection with no candidate returns null, which the page already renders
 * as "not harmonised yet".
 *
 * @param {string|null} dir Artifact directory, or null when none is configured.
 * @param {string} collection AMRnet collection key.
 * @returns {Promise<object|null>} Summary, or null.
 */
export async function pendingFor(dir, collection) {
  if (!dir) return null;

  const candidate = await candidateFor(dir, collection).catch(() => null);
  if (!candidate) return null;

  const { source, manifest, entry } = candidate;
  return {
    ready: entry.included,
    excluded: entry.excluded,
    createdAt: manifest.finishedAt ?? manifest.startedAt,
    source,
    runId: manifest.runId,
    // Why genomes were held back, highest first, so the curator can see
    // whether an unusual number of exclusions is about to be published past.
    exclusions: manifest.reports?.harmonise?.exclusions ?? [],
  };
}
