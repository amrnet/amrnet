/**
 * The release history: what is published, by whom, and what can be rolled
 * back to.
 *
 * Lives in the admin database alongside the curator accounts, because it is
 * curation metadata rather than genome data, and because a curator looking at
 * the dashboard needs it even when an organism's own database is mid-publish.
 *
 * One document per published version:
 *
 *   { organism, version, publishedAt, publishedBy, genomes, included,
 *     excluded, artifact, live, archived }
 *
 * `live` marks the version the dashboard is currently serving — exactly one
 * per organism. `archived` says whether the versioned copy still exists; an
 * old release stays in the history after its data has been pruned, so the
 * page can show that v14 existed without offering a Restore button for it.
 */

import { CURATOR_DB } from '../../config/curators.js';

export const RELEASES_COLLECTION = 'releases';

/**
 * Open the releases collection.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @returns {import('mongodb').Collection} The releases collection.
 */
export function releasesCollection(client) {
  return client.db(CURATOR_DB).collection(RELEASES_COLLECTION);
}

/**
 * Every release for an organism, newest first.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @returns {Promise<object[]>} Release documents.
 */
export async function listReleases(client, organism) {
  return releasesCollection(client).find({ organism }).sort({ version: -1 }).toArray();
}

/**
 * The release the dashboard is currently serving.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @returns {Promise<object|null>} Release document, or null before the first
 *   publish.
 */
export async function liveRelease(client, organism) {
  return releasesCollection(client).findOne({ organism, live: true });
}

/**
 * The next version number for an organism.
 *
 * Counts from the whole history rather than from the live release, so a
 * version number is never reused after a rollback.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @returns {Promise<number>} Next version, starting at 1.
 */
export async function nextVersion(client, organism) {
  const [latest] = await releasesCollection(client).find({ organism }).sort({ version: -1 }).limit(1).toArray();
  return latest ? latest.version + 1 : 1;
}

/**
 * Record a new release and make it the live one.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {object} release Release fields.
 * @returns {Promise<object>} The stored document.
 */
export async function recordRelease(client, release) {
  const col = releasesCollection(client);
  const doc = { ...release, live: true, archived: true };
  await col.updateMany({ organism: release.organism, live: true }, { $set: { live: false } });
  await col.replaceOne({ organism: release.organism, version: release.version }, doc, { upsert: true });
  return doc;
}

/**
 * Move the live marker to an existing release, for a rollback.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @param {number} version Version becoming live.
 * @returns {Promise<void>} Resolves when the marker has moved.
 */
export async function markLive(client, organism, version) {
  const col = releasesCollection(client);
  await col.updateMany({ organism, live: true }, { $set: { live: false } });
  await col.updateOne({ organism, version }, { $set: { live: true } });
}

/**
 * Note that a version's data has been pruned.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @param {number} version Version whose copy was dropped.
 * @returns {Promise<void>} Resolves when recorded.
 */
export async function markPruned(client, organism, version) {
  await releasesCollection(client).updateOne({ organism, version }, { $set: { archived: false } });
}

/**
 * Indexes the releases collection needs.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @returns {Promise<void>} Resolves when the indexes exist.
 */
export async function ensureReleaseIndexes(client) {
  const col = releasesCollection(client);
  await col.createIndex({ organism: 1, version: -1 }, { unique: true });
  await col.createIndex({ organism: 1, live: 1 });
}
