#!/usr/bin/env node
/**
 * Run the ingestion engine's stages 1 to 4 for one upstream source and leave a
 * release artifact in a directory.
 *
 * This is the command the scheduled container runs, once per source. It does
 * not touch MongoDB and it does not know about any object store: it reads
 * upstream, writes files, and prints what it did. Whatever runs it copies the
 * directory up and stage 5 publishes from there, on the server that owns the
 * database.
 *
 * Usage:
 *
 *   # one source into a directory
 *   node scripts/etl-run.js --source senterica --out /tmp/run
 *
 *   # compare against the previous run and stop early if upstream has not moved
 *   node scripts/etl-run.js --source kpneumo --out /tmp/run --previous /tmp/last/manifest.json
 *
 *   # download regardless of the count
 *   node scripts/etl-run.js --source kpneumo --out /tmp/run --force
 *
 *   # the source list, for whatever schedules this
 *   node scripts/etl-run.js --list
 *
 * Needs the upstream credential for the source it is given:
 * PATHOGENWATCH_API_KEY, ENTEROBASE_API_TOKEN or ENTEROBASE_ECOLI_API_TOKEN.
 * A missing credential is an error at the point of use, never a silent
 * unauthenticated request.
 */

import path from 'node:path';
import { buildArtifact, MANIFEST_FILE, readManifest, runIdFor } from '../engine/artifact/index.js';
import { SOURCES } from '../engine/artifact/sources.js';

// Load .env when it is there, for local runs. In the container the credentials
// arrive as real environment variables from Secrets Manager and there is no
// node_modules at all, so this cannot be a hard dependency.
try {
  await import('dotenv/config');
} catch {
  // Nothing to load: the environment is expected to be set already.
}

/**
 * Parse the command line.
 *
 * @param {string[]} argv Raw arguments.
 * @returns {object} Parsed options.
 */
function parseArgs(argv) {
  const options = { source: null, out: null, previous: null, runId: null, force: false, list: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--list') {
      options.list = true;
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '--source' || arg === '--out' || arg === '--previous' || arg === '--run-id') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} needs a value`);
      }
      const key = arg === '--run-id' ? 'runId' : arg.slice(2);
      options[key] = value;
      i += 1;
    } else {
      throw new Error(`unknown argument '${arg}'`);
    }
  }

  if (options.list) return options;

  if (!options.source) throw new Error(`--source is required. One of: ${SOURCES.join(', ')}`);
  if (!SOURCES.includes(options.source)) {
    throw new Error(`unknown source '${options.source}'. One of: ${SOURCES.join(', ')}`);
  }
  if (!options.out) throw new Error('--out is required');

  return options;
}

/**
 * Print what a finished run produced.
 *
 * @param {object} manifest The manifest buildArtifact returned.
 * @param {string} outDir Where it was written.
 * @returns {void}
 */
function report(manifest, outDir) {
  const n = value => (value === null || value === undefined ? '?' : value.toLocaleString('en-GB'));

  if (manifest.skipped) {
    console.log(`${manifest.source}: skipped — ${manifest.skippedBecause}`);
    console.log(`  manifest: ${path.join(outDir, MANIFEST_FILE)}`);
    return;
  }

  console.log(`${manifest.source}: ${n(manifest.raw.rows)} rows downloaded (${manifest.kind})`);

  // What the side files reached. An artifact with no Pathovar has no decoli in
  // it at all, so this belongs in the run's own words, not just in the counts.
  const attached = manifest.reports?.download?.attached;
  for (const [what, reached] of Object.entries(attached ?? {})) {
    if (reached === null) continue;
    console.log(`  ${what}: attached to ${n(reached)} rows`);
  }
  if (manifest.upstream?.note) {
    console.log(`  upstream: ${manifest.upstream.note}`);
  }
  for (const entry of manifest.files) {
    console.log(`  ${entry.collection}: ${n(entry.included)} included, ${n(entry.excluded)} excluded → ${entry.file}`);
  }
  for (const exclusion of manifest.reports.harmonise?.exclusions ?? []) {
    console.log(`  excluded by ${exclusion.label}: ${n(exclusion.count)}`);
  }
  console.log(`  manifest: ${path.join(outDir, MANIFEST_FILE)}`);
}

/**
 * Run one source.
 *
 * @returns {Promise<void>} Resolves when the artifact is written.
 */
async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.list) {
    console.log(JSON.stringify(SOURCES));
    return;
  }

  const runId = options.runId ?? runIdFor();
  const outDir = path.resolve(options.out);
  const previous = options.previous ? await readManifest(path.resolve(options.previous)) : null;

  if (options.previous && !previous) {
    // Worth saying out loud: a typo'd path and a genuine first run look the
    // same from here, and only one of them means "download everything".
    console.warn(`No previous manifest at ${options.previous}; treating this as a first run.`);
  }

  const manifest = await buildArtifact({
    source: options.source,
    outDir,
    previous,
    runId,
    skipUnchanged: !options.force,
    onProgress: message => console.log(`  ${message}`),
  });

  report(manifest, outDir);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
