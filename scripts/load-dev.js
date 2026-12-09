#!/usr/bin/env node
/**
 * Load catalogued collections into a development database.
 *
 * Development data lives in a second mongod on the application host, with the
 * same database names as production, which is what lets the application read
 * it with no change beyond MONGODB_URI. That means the names alone cannot
 * tell a dev load from a production one, so this checks the *server*: it
 * refuses to write to one that carries a release history, because only the
 * curated production instance has one.
 *
 * `--prefix` is for the other shape — dev databases inside the production
 * server. Then the names are prefixed and must not resolve to a production
 * one. The application cannot read those without being taught the prefix.
 *
 * It deliberately does NOT use engine/publish. That stage records a release in
 * the curation database and marks it live, which on a shared instance would
 * rewrite production's release history and tell the curation page that a
 * version it cannot see is the live one. A dev load has nothing to roll back
 * to, so it stages and swaps within its own database and records nothing.
 *
 * Usage:
 *   node --env-file=.env scripts/load-dev.js --uri <uri> \
 *     [--prefix dev_] [--only senterica,ecoli] [--limit N] [--dry]
 *
 * `--dry` reads and catalogues but writes nothing, which is the honest way to
 * see the row counts before touching a shared host.
 */

import { MongoClient } from 'mongodb';

import { catalogue } from '../engine/catalogue/index.js';
import { downloadedTargets, hasDownload, readDownload } from '../engine/download/artifact.js';
import { harmonise } from '../engine/harmonise/index.js';
import { CANONICAL, DASHBOARD_VIEW } from '../shared/fieldNames.js';
import { CURATOR_DB } from '../config/curators.js';
import { RELEASES_COLLECTION } from '../engine/publish/releases.js';
import { ORGANISM_COLLECTIONS, collectionFor } from '../shared/organismCollections.js';
import { versionStamp } from '../config/dataVersion.js';

const BATCH_SIZE = 5000;

const stamp = () => new Date().toISOString();
const log = message => console.log(`${stamp()} ${message}`);
const count = n => Number(n).toLocaleString('en-GB');

/** Every database name this must never write to. */
const PRODUCTION_DATABASES = new Set([CURATOR_DB, ...Object.values(ORGANISM_COLLECTIONS).map(entry => entry.dbName)]);

function parseArgs(argv) {
  const options = { uri: null, prefix: null, only: null, limit: null, dry: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--uri') options.uri = argv[++i];
    else if (arg === '--prefix') options.prefix = argv[++i];
    else if (arg === '--only') options.only = argv[++i].split(',').map(name => name.trim());
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else if (arg === '--dry') options.dry = true;
    else throw new Error(`unknown argument '${arg}'`);
  }
  return options;
}

/**
 * Where a collection's dev copy lives.
 *
 * Throws rather than returning a production name, so the guard cannot be
 * skipped by passing an empty or odd prefix.
 */
export function devTarget(organism, prefix) {
  const { dbName, collectionName } = collectionFor(organism);
  if (prefix == null || prefix === '') return { dbName, collectionName };

  const devDb = `${prefix}${dbName}`;
  if (PRODUCTION_DATABASES.has(devDb)) {
    throw new Error(`load-dev: prefix '${prefix}' resolves to the production database '${devDb}'`);
  }
  return { dbName: devDb, collectionName };
}

/**
 * Refuse a server that looks like production.
 *
 * A release history is the mark: engine/publish records one for every
 * published version, so the curated instance has documents here and a fresh
 * dev server has none. Checked when the load would use production's own
 * database names — with a prefix the names are already out of the way.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string|null} prefix Database prefix, if any.
 * @returns {Promise<void>} Rejects if the server carries a release history.
 */
export async function refuseProductionServer(client, prefix) {
  if (prefix) return;

  const releases = await client.db(CURATOR_DB).collection(RELEASES_COLLECTION).countDocuments({}, { limit: 1 });
  if (releases > 0) {
    throw new Error(
      `load-dev: ${CURATOR_DB}.${RELEASES_COLLECTION} has a release history, so this is the production server. ` +
        'Point --uri at the development mongod, or pass --prefix to write beside production instead.',
    );
  }
}

/** Load one collection, staging first so a failure leaves nothing half-written. */
async function loadCollection(client, organism, rows, options) {
  const { dbName, collectionName } = devTarget(organism, options.prefix);

  // Only what the dashboard includes, the same rule publish() applies.
  const included = rows.filter(row => row[CANONICAL.dashboardView] !== DASHBOARD_VIEW.exclude);
  const excluded = rows.length - included.length;

  if (options.dry) {
    log(
      `  ${organism}: would load ${count(included.length)} into ${dbName}.${collectionName} (${count(excluded)} excluded)`,
    );
    return { organism, dbName, collectionName, loaded: included.length, excluded, written: false };
  }

  if (included.length === 0) {
    log(`  ${organism}: nothing the dashboard includes, leaving ${dbName}.${collectionName} alone`);
    return { organism, dbName, collectionName, loaded: 0, excluded, written: false };
  }

  const marks = versionStamp({});
  for (const row of included) Object.assign(row, marks);

  const db = client.db(dbName);
  const staging = `${collectionName}_staging`;
  await db
    .collection(staging)
    .drop()
    .catch(() => {});

  for (let i = 0; i < included.length; i += BATCH_SIZE) {
    await db.collection(staging).insertMany(included.slice(i, i + BATCH_SIZE), { ordered: false });
  }

  // $out renames rather than deleting and reinserting, so a reader sees the
  // old collection or the new one and nothing in between.
  await db
    .collection(staging)
    .aggregate([{ $out: collectionName }], { allowDiskUse: true })
    .toArray();
  await db
    .collection(staging)
    .drop()
    .catch(() => {});

  log(`  ${organism}: ${count(included.length)} into ${dbName}.${collectionName} (${count(excluded)} excluded)`);
  return { organism, dbName, collectionName, loaded: included.length, excluded, written: true };
}

async function loadTarget(client, target, options) {
  log(`${target}: reading the download`);
  const { rows } = await readDownload(target, { limit: options.limit, onProgress: message => log(message) });

  const { rows: harmonised } = harmonise(rows, { organism: target });
  const { collections } = catalogue(harmonised, { database: target });

  const results = [];
  for (const [organism, bucket] of Object.entries(collections)) {
    if (bucket.rows.length === 0) {
      log(`  ${organism}: empty, skipped`);
      continue;
    }
    results.push(await loadCollection(client, organism, bucket.rows, options));
  }
  return results;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const uri = options.uri ?? process.env.MONGODB_DEV_URI;
  if (!uri) throw new Error('load-dev: --uri is required (or set MONGODB_DEV_URI)');

  // Check the prefix against every collection before reading a single row.
  // Left to the write path this fires only after a database has been read and
  // harmonised, which on senterica is minutes of work thrown away.
  for (const organism of Object.keys(ORGANISM_COLLECTIONS)) devTarget(organism, options.prefix);

  const targets = (options.only ?? downloadedTargets()).filter(target => {
    if (hasDownload(target)) return true;
    log(`${target}: no download on disk, skipping`);
    return false;
  });
  if (targets.length === 0) throw new Error('load-dev: nothing to load');

  const where = options.prefix ? `with prefix '${options.prefix}'` : 'under the production database names';
  log(`${options.dry ? 'DRY RUN — ' : ''}loading ${targets.join(', ')} ${where}`);

  const client = new MongoClient(uri);
  await client.connect();
  try {
    // Before anything is read: the names alone do not say which server this
    // is, so ask the server.
    await refuseProductionServer(client, options.prefix);

    const results = [];
    for (const target of targets) results.push(...(await loadTarget(client, target, options)));

    log('');
    log(options.dry ? 'nothing was written' : `loaded ${results.filter(r => r.written).length} collection(s)`);
    for (const result of results) {
      log(`  ${`${result.dbName}.${result.collectionName}`.padEnd(44)} ${count(result.loaded).padStart(9)} rows`);
    }
  } finally {
    await client.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
