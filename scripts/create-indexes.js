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
// so query plans do not change. A separate cleanup pass is not needed; the
// one-off `infra/nectar/align-index-names.js` that used to do this has been
// removed.
//
// A collection that fails no longer aborts the rest of the run; failures are
// summarised at the end and set a non-zero exit code.
//
// Pass --expect-host to refuse to touch anything unless the server is the one
// you meant. Worth it when MONGODB_URI points down an SSH tunnel, where a
// tunnel bound to the wrong address reaches a local mongod instead:
//
//   yarn db:indexes --expect-host amrnet-db-1
//
// The check reads serverStatus, which needs more than readWrite, and nothing
// is created if the host cannot be read. Without the flag there is no check.
//
// The target collections and the set of indexes live in scripts/indexes.js.
import { MongoClient } from 'mongodb';
import { pathToFileURL } from 'url';
import { getMongoConfig } from '../config/db.js';
import { createIndexes, hostMatches, parseArgs, readServerHost } from './indexes.js';

async function main(argv = process.argv.slice(2)) {
  let expectHost;
  try {
    ({ expectHost } = parseArgs(argv));
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const { uri, options } = getMongoConfig();
  const client = new MongoClient(uri, options);
  let failures = [];

  try {
    await client.connect();

    if (expectHost) {
      const host = await readServerHost(client);
      if (!hostMatches(host, expectHost)) {
        console.error(`❌ Refusing to run: connected to '${host}', expected '${expectHost}'. Nothing was changed.`);
        process.exitCode = 1;
        return;
      }
      console.log(`Host is ${host}, as expected.`);
    }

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
