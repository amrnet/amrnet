/**
 * Stage 3 as a dry run: harmonise and catalogue a download, record what
 * publishing it would do, and change nothing that is live.
 *
 * This is what fills the "Review update" panel on the curation page. The
 * curator sees the split — how many genomes are ready, how many are excluded
 * and by which rule — before anything replaces a published collection.
 *
 * A download is per upstream database and a database feeds several AMRnet
 * collections, so one run produces one result per collection. The projection
 * compares each collection's **included** rows against what is live, because
 * ``publish`` writes only the included ones: comparing totals would promise
 * the curator a jump that publishing will not deliver.
 */

import { randomUUID } from 'node:crypto';
import { harmonise } from '../harmonise/index.js';
import { validatorsFor } from '../harmonise/rules.js';
import { summarise } from '../harmonise/summarise.js';
import { catalogue, LINEAGE_FIELD } from '../catalogue/index.js';
import { collectionFor } from '../../shared/organismCollections.js';
import { liveRelease } from '../publish/releases.js';
import { ensureDryRunIndexes, recordDryRun } from './dryruns.js';
import { CURRENT } from '../../config/dataVersion.js';

/**
 * How many genomes are live for a collection.
 *
 * Estimated, like the curation page's own figure, and 0 when the collection
 * does not exist yet. A dry run must not fail because a collection has never
 * been published — that is exactly the case where a curator needs the review.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism AMRnet collection key.
 * @returns {Promise<number>} Genome count.
 */
async function liveCount(client, organism) {
  const { dbName, collectionName } = collectionFor(organism);
  try {
    return await client.db(dbName).collection(collectionName).estimatedDocumentCount();
  } catch {
    return 0;
  }
}

/**
 * Harmonise and catalogue a download without publishing it.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {object} options Options.
 * @param {string} options.database Upstream database key ('senterica',
 *   'ecoli') or a Pathogenwatch collection key ('styphi', ...).
 * @param {object[]} options.rows Raw downloaded rows. Not modified.
 * @param {string} options.requestedBy Curator username, for the audit trail.
 * @param {string} [options.artifact] Object-store key of the raw download,
 *   once stage 2 exists. Null until then, and recorded as null rather than
 *   omitted, so a run that cannot be traced to its bytes says so.
 * @param {number} [options.maxYear] Latest plausible collection year.
 * @param {Date} [options.now] Run timestamp, injectable for tests.
 * @returns {Promise<{runId: string, database: string, createdAt: Date,
 *   collections: object[]}>} The recorded run.
 */
export async function dryRun(client, { database, rows, requestedBy, artifact = null, maxYear, now } = {}) {
  if (!database) throw new Error('dryRun: a database is required');
  if (!Array.isArray(rows)) throw new Error('dryRun: rows must be an array');
  if (!requestedBy) throw new Error('dryRun: requestedBy is required, so the history says who asked for it');

  await ensureDryRunIndexes(client);

  const { rows: harmonised, report } = harmonise(rows, { organism: database, maxYear });
  const { collections } = catalogue(harmonised, { database });
  const validators = validatorsFor(database);

  const runId = randomUUID();
  // The version this run would stamp, recorded now so the review names the
  // same version the publish will write.
  const dataVersion = CURRENT;
  const createdAt = now ?? new Date();

  const docs = await Promise.all(
    Object.entries(collections).map(async ([organism, bucket]) => {
      const counts = summarise(bucket.rows, validators);
      const [genomes, live] = await Promise.all([liveCount(client, organism), liveRelease(client, organism)]);
      const withLineage = bucket.rows.filter(row => row[LINEAGE_FIELD]).length;
      // Lineages named without the HC50 tiebreak the published rules ask for,
      // because the download carried no d50 column. Enterobase does send one,
      // so a non-zero count here on a real run means a column went missing
      // upstream rather than that the data never had it.
      const lineageWithoutHc50 = bucket.rows.filter(
        row => row[LINEAGE_FIELD] && (row.HC50 === undefined || row.HC50 === null || row.HC50 === ''),
      ).length;

      return {
        runId,
        organism,
        database,
        createdAt,
        dataVersion,
        requestedBy,
        artifact,
        ...counts,
        // A genome with no lineage is still published; a sharp drop here
        // usually means a clustering column did not arrive in the download.
        withLineage,
        withoutLineage: bucket.rows.length - withLineage,
        lineageWithoutHc50,
        projection: {
          liveGenomes: genomes,
          liveVersion: live?.version ?? null,
          // What publish() would write, and the change the curator approves.
          willPublish: counts.included,
          delta: counts.included - genomes,
          nextVersion: (live?.version ?? 0) + 1,
          // publish() refuses an empty collection rather than wiping the live
          // one, so say that here instead of at the moment of publishing.
          refusesToPublish: counts.included === 0,
        },
      };
    }),
  );

  await recordDryRun(client, docs);

  return {
    runId,
    database,
    createdAt,
    requestedBy,
    artifact,
    dataVersion,
    // The database-wide figures, for a run that spans several collections.
    download: { total: report.total, included: report.included, excluded: report.excluded },
    collections: docs.sort((a, b) => a.organism.localeCompare(b.organism)),
  };
}

export { dryRunById, dryRunsCollection, ensureDryRunIndexes, latestDryRun, DRY_RUNS_COLLECTION } from './dryruns.js';
