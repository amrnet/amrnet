/**
 * Stage 5 of the ingestion engine: publishing, and rolling back.
 *
 * This is the only stage that writes anything. Stages 3 and 4 are pure, so a
 * curator can be shown exactly what this will do before they press the button.
 *
 * How a version is stored
 * -----------------------
 *
 * Each organism already has its own database and a live collection the API
 * reads by a fixed name — ``amrnetdb_styphi``, ``amrnetdb_ints`` and so on
 * (see shared/organismCollections.js). That name does not change, so nothing
 * in the API or the dashboard has to know about versions.
 *
 * Beside it sit archived copies named ``<collection>_v<n>``. The live
 * collection *is* the current version; the archives are the versions before
 * it. Publishing therefore means: archive what is live, then replace it.
 *
 * Both of those are done with ``$out``, which MongoDB implements by writing a
 * temporary collection and renaming it over the target. That matters here for
 * two reasons: readers see either the old collection or the new one and never
 * an empty one, and the target's indexes survive the replacement. A two-step
 * rename would leave a window where the dashboard reports zero genomes.
 *
 * What is *not* atomic is the publish as a whole. If the process dies between
 * archiving and replacing, the live collection still holds the old version and
 * no release is recorded — the state a retry starts from. The failure mode is
 * a wasted archive, not a half-published database.
 *
 * @example
 * const result = await publish(client, {
 *   organism: 'kpneumo',
 *   rows: catalogued.collections.kpneumo.rows,
 *   publishedBy: 'kat.hol',
 * });
 * result.version; // 19
 */

import { collectionFor } from '../../shared/organismCollections.js';
import { CANONICAL, DASHBOARD_VIEW } from '../../shared/fieldNames.js';
import { CURRENT, versionStamp } from '../../config/dataVersion.js';
import {
  ensureReleaseIndexes,
  listReleases,
  liveRelease,
  markLive,
  markPruned,
  nextVersion,
  recordRelease,
} from './releases.js';

/** How many superseded versions to keep. Agreed with the curators. */
export const KEEP_VERSIONS = 2;

/** Rows per insert batch. Large collections run to hundreds of thousands. */
const BATCH_SIZE = 5000;

/**
 * Name of the archived copy of a version.
 *
 * @param {string} collectionName Live collection name.
 * @param {number} version Version number.
 * @returns {string} Archive collection name.
 */
export function archiveName(collectionName, version) {
  return `${collectionName}_v${version}`;
}

/**
 * Whether a collection exists in a database.
 *
 * @param {import('mongodb').Db} db Database.
 * @param {string} name Collection name.
 * @returns {Promise<boolean>} True when present.
 */
async function exists(db, name) {
  const found = await db.listCollections({ name }, { nameOnly: true }).toArray();
  return found.length > 0;
}

/**
 * Copy a collection over another, replacing it.
 *
 * Uses $out so the replacement is a rename rather than a delete-and-insert:
 * readers never see a partially filled collection, and the target keeps its
 * indexes.
 *
 * @param {import('mongodb').Db} db Database holding both collections.
 * @param {string} from Source collection.
 * @param {string} to Target collection, replaced if it exists.
 * @returns {Promise<void>} Resolves when the copy is in place.
 */
async function copyOver(db, from, to) {
  await db
    .collection(from)
    .aggregate([{ $out: to }], { allowDiskUse: true })
    .toArray();
}

/**
 * Publish catalogued rows as a new version of an organism's collection.
 *
 * Only rows the harmonisation stage marked `Include` are published; excluded
 * rows are counted and left behind, since the dashboard must not show them.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {object} options Options.
 * @param {string} options.organism Organism key.
 * @param {object[]} options.rows Catalogued rows for this organism.
 * @param {string} options.publishedBy Curator username.
 * @param {string} [options.artifact] Object-store key of the raw download.
 * @param {number} [options.keep] Superseded versions to retain.
 * @returns {Promise<object>} The recorded release.
 */
export async function publish(
  client,
  { organism, rows, publishedBy, artifact = null, keep = KEEP_VERSIONS, dataVersion = CURRENT, date } = {},
) {
  if (!organism) throw new Error('publish: an organism is required');
  if (!Array.isArray(rows)) throw new Error('publish: rows must be an array');
  if (!publishedBy) throw new Error('publish: publishedBy is required, so the history says who did it');

  const { dbName, collectionName } = collectionFor(organism);
  const db = client.db(dbName);

  await ensureReleaseIndexes(client);

  const included = rows.filter(row => row[CANONICAL.dashboardView] !== DASHBOARD_VIEW.exclude);
  const excluded = rows.length - included.length;

  // Stamp every document with the version that wrote it. The release record
  // below carries the same stamp, so a figure that looks wrong on the
  // dashboard leads back to the run, and the run to its artifact.
  const stamp = versionStamp({ version: dataVersion, date });
  for (const row of included) Object.assign(row, stamp);
  const version = await nextVersion(client, organism);
  const previous = await liveRelease(client, organism);

  // 1. Archive the live version, if there is one, so it can be restored.
  if (previous && (await exists(db, collectionName))) {
    await copyOver(db, collectionName, archiveName(collectionName, previous.version));
  }

  // 2. Stage the new version beside the live collection. Staged separately so
  //    a failure part-way through loading leaves the live data untouched.
  const staging = `${collectionName}_staging`;
  await db
    .collection(staging)
    .drop()
    .catch(() => {});
  for (let i = 0; i < included.length; i += BATCH_SIZE) {
    await db.collection(staging).insertMany(included.slice(i, i + BATCH_SIZE), { ordered: false });
  }

  // 3. Swap it in. One $out, so readers see old or new and nothing between.
  if (included.length > 0) {
    await copyOver(db, staging, collectionName);
  } else {
    // $out on an empty source is a no-op, which would silently keep the old
    // data live. Publishing nothing is almost certainly a mistake upstream,
    // so refuse rather than guess.
    await db
      .collection(staging)
      .drop()
      .catch(() => {});
    throw new Error(`publish: refusing to publish 0 genomes to ${organism}; the live version is unchanged`);
  }
  await db
    .collection(staging)
    .drop()
    .catch(() => {});

  // 4. Record it, and only then prune, so the history is never ahead of
  //    the data.
  const release = await recordRelease(client, {
    organism,
    version,
    publishedAt: new Date().toISOString(),
    publishedBy,
    genomes: included.length,
    included: included.length,
    excluded,
    artifact,
    // Same stamp as the documents this release wrote.
    dataVersion,
    amrnetdb_date: stamp.amrnetdb_date,
  });

  await prune(client, organism, keep);
  return release;
}

/**
 * Restore a previously published version.
 *
 * The version being replaced is archived first, so a rollback can itself be
 * rolled back.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {object} options Options.
 * @param {string} options.organism Organism key.
 * @param {number} options.version Version to restore.
 * @param {number} [options.keep] Superseded versions to retain.
 * @returns {Promise<object>} The release that is now live.
 */
export async function rollback(client, { organism, version, keep = KEEP_VERSIONS } = {}) {
  if (!organism) throw new Error('rollback: an organism is required');
  if (typeof version !== 'number') throw new Error('rollback: a version number is required');

  const { dbName, collectionName } = collectionFor(organism);
  const db = client.db(dbName);

  const releases = await listReleases(client, organism);
  const target = releases.find(entry => entry.version === version);
  if (!target) {
    throw new Error(`rollback: ${organism} has no version ${version}`);
  }
  if (target.live) {
    throw new Error(`rollback: ${organism} v${version} is already live`);
  }
  if (!target.archived) {
    throw new Error(`rollback: ${organism} v${version} has been pruned and cannot be restored`);
  }

  const archive = archiveName(collectionName, version);
  if (!(await exists(db, archive))) {
    // The history says it is there and it is not. Say so plainly rather than
    // replacing the live collection with nothing.
    await markPruned(client, organism, version);
    throw new Error(`rollback: ${organism} v${version} is recorded but its data is missing`);
  }

  const current = await liveRelease(client, organism);
  if (current && (await exists(db, collectionName))) {
    await copyOver(db, collectionName, archiveName(collectionName, current.version));
  }

  await copyOver(db, archive, collectionName);
  await markLive(client, organism, version);
  await prune(client, organism, keep);

  return (await listReleases(client, organism)).find(entry => entry.version === version);
}

/**
 * Drop archived copies beyond the retention limit.
 *
 * The live version is never pruned, and neither is the history: a pruned
 * release stays listed, marked as no longer restorable, so the curation page
 * can show that it existed.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @param {number} [keep] How many superseded versions to retain.
 * @returns {Promise<number[]>} Versions whose data was dropped.
 */
export async function prune(client, organism, keep = KEEP_VERSIONS) {
  const { dbName, collectionName } = collectionFor(organism);
  const db = client.db(dbName);

  const releases = await listReleases(client, organism);
  const superseded = releases.filter(entry => !entry.live && entry.archived);
  const dropped = [];

  for (const entry of superseded.slice(keep)) {
    await db
      .collection(archiveName(collectionName, entry.version))
      .drop()
      .catch(() => {});
    await markPruned(client, organism, entry.version);
    dropped.push(entry.version);
  }
  return dropped;
}

export { listReleases, liveRelease } from './releases.js';
