// Create (or re-create) the indexes the dashboard aggregations rely on.
//
//   yarn db:indexes
//
// README
// ------
// The script is idempotent and safe to run twice in a row. It reconciles
// legacy index names itself: MongoDB refuses `createIndex` when an index on the
// same key already exists under a different name, and production carries
// several such names (COUNTRY_ONLY_1, DATE_1, "dashboard view_1_DATE_1"). Those
// are dropped and recreated under the name the app expects, with the same key,
// so query plans do not change. A separate cleanup pass is no longer needed —
// `infra/nectar/align-index-names.js` (branch infra/nectar-migration) did this
// as a one-off and can be retired.
//
// A collection that fails no longer aborts the rest of the run; failures are
// summarised at the end and set a non-zero exit code.
//
// The target collections and the set of indexes live in scripts/indexes.js.
import { MongoClient } from 'mongodb';
import { pathToFileURL } from 'url';
import { getMongoConfig } from '../config/db.js';
import { createIndexes } from './indexes.js';

async function main() {
  const { uri, options } = getMongoConfig();
  const client = new MongoClient(uri, options);
  let failures = [];

  try {
    await client.connect();
    failures = await createIndexes(client);
  } catch (err) {
    console.error('❌ Failed to create indexes:', err.message);
    process.exitCode = 1;
    return;
  } finally {
    await client.close();
  }

  if (failures.length > 0) {
    console.error(`\n❌ ${failures.length} index(es) could not be created:`);
    for (const { db, collection, name, error } of failures) {
      console.error(`   ${db}.${collection} ${name}: ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log('\n✅ All indexes created successfully');
}

// Only run when invoked directly, so importing this file connects to nothing.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
