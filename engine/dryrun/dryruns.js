/**
 * The ``dry_runs`` collection in ``amrnet_admin``.
 *
 * One document per AMRnet collection per run, not one per run: the curation
 * page asks "what is pending for shige?", and a curator's remit is a set of
 * collections, not of upstream databases. The documents of one run share a
 * ``runId`` so the E. coli database's three collections can still be read back
 * together.
 *
 * A dry run never writes to an organism's own database. It only records what
 * publishing *would* do, which is the whole point of it.
 */

import { CURATOR_DB } from '../../config/curators.js';

export const DRY_RUNS_COLLECTION = 'dry_runs';

/**
 * Open the dry-runs collection.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @returns {import('mongodb').Collection} The dry-runs collection.
 */
export function dryRunsCollection(client) {
  return client.db(CURATOR_DB).collection(DRY_RUNS_COLLECTION);
}

/**
 * Store the per-collection results of one run.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {object[]} docs One document per collection.
 * @returns {Promise<object[]>} The stored documents.
 */
export async function recordDryRun(client, docs) {
  if (docs.length === 0) return [];
  await dryRunsCollection(client).insertMany(docs, { ordered: false });
  return docs;
}

/**
 * The most recent dry run for a collection.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism AMRnet collection key.
 * @returns {Promise<object|null>} The document, or null when none has run.
 */
export async function latestDryRun(client, organism) {
  return dryRunsCollection(client).findOne({ organism }, { sort: { createdAt: -1 } });
}

/**
 * Every collection's result from one run.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} runId Run identifier.
 * @returns {Promise<object[]>} Documents, in collection-name order.
 */
export async function dryRunById(client, runId) {
  return dryRunsCollection(client).find({ runId }).sort({ organism: 1 }).toArray();
}

/**
 * Indexes the dry-runs collection needs.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @returns {Promise<void>} Resolves when the indexes exist.
 */
export async function ensureDryRunIndexes(client) {
  const col = dryRunsCollection(client);
  // The page's query: newest for one collection.
  await col.createIndex({ organism: 1, createdAt: -1 });
  // Reading one run back whole.
  await col.createIndex({ runId: 1, organism: 1 }, { unique: true });
}
