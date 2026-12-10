/**
 * Backfill PURPOSE OF SAMPLING on the collections nobody has curated.
 *
 * The engine writes this field from 'Non Targeted [Other]' on every load (see
 * purposeOfSampling in engine/harmonise/columns.js), so a collection published
 * after that change already carries it. This is for the collections already in
 * a database from before, which would otherwise wait for their next release.
 *
 * styphi and ngono are skipped: they are curated, their curation owns the
 * value, and styphi already holds several ('Non Targeted [Reference lab]', '-'
 * and others) that must not be flattened into one.
 *
 * The update only ever adds the field — the filter requires it to be absent —
 * so running this twice changes nothing the first run did not, and no existing
 * value is overwritten.
 *
 * Usage:
 *   MONGODB_URI="mongodb://127.0.0.1:27021" node scripts/backfill-purpose-of-sampling.mjs
 *   ... --apply     to write; without it the script only reports
 */

import { MongoClient } from 'mongodb';
import { CURATED_COLLECTIONS, PURPOSE_UNCURATED } from '../engine/harmonise/columns.js';

const URI = process.env.MONGODB_URI;
if (!URI) {
  console.error('ERROR: set MONGODB_URI before running.');
  process.exit(1);
}

const APPLY = process.argv.includes('--apply');

/** Same map the API uses (routes/api/api.js). */
const COLLECTIONS = {
  styphi: { dbName: 'styphi', collectionName: 'amrnetdb_styphi' },
  kpneumo: { dbName: 'kpneumo', collectionName: 'amrnetdb_kpneumo' },
  ngono: { dbName: 'ngono', collectionName: 'amrnetdb_ngono' },
  ecoli: { dbName: 'ecoli', collectionName: 'amrnetdb_ecoli' },
  decoli: { dbName: 'decoli', collectionName: 'amrnetdb_decoli' },
  shige: { dbName: 'shige', collectionName: 'amrnetdb_shige' },
  senterica: { dbName: 'senterica', collectionName: 'amrnetdb_senterica' },
  sentericaints: { dbName: 'sentericaints', collectionName: 'amrnetdb_ints' },
  saureus: { dbName: 'saureus', collectionName: 'amrnetdb_saureus' },
  strepneumo: { dbName: 'strepneumo', collectionName: 'amrnetdb_spneumo' },
};

const FIELD = 'PURPOSE OF SAMPLING';

async function main() {
  const client = new MongoClient(URI);
  await client.connect();
  console.log(APPLY ? 'Writing.' : 'Reporting only — pass --apply to write.');
  console.log(`Value: ${JSON.stringify(PURPOSE_UNCURATED)}`);
  console.log('');

  let changed = 0;
  for (const [organism, { dbName, collectionName }] of Object.entries(COLLECTIONS)) {
    const collection = client.db(dbName).collection(collectionName);
    if (CURATED_COLLECTIONS.includes(organism)) {
      console.log(`${organism.padEnd(14)} skipped — curated`);
      continue;
    }
    const missing = await collection.countDocuments({ [FIELD]: { $exists: false } });
    if (!APPLY) {
      console.log(`${organism.padEnd(14)} ${String(missing).padStart(8)} would be set`);
      continue;
    }
    const { modifiedCount } = await collection.updateMany(
      { [FIELD]: { $exists: false } },
      { $set: { [FIELD]: PURPOSE_UNCURATED } },
    );
    changed += modifiedCount;
    console.log(`${organism.padEnd(14)} ${String(modifiedCount).padStart(8)} set`);
  }

  console.log('');
  console.log(APPLY ? `Total set: ${changed}` : 'Nothing written.');
  await client.close();
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
