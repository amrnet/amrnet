// Drop indexes that hold a key the current code wants but under an older name.
//
// MongoDB refuses createIndex when an index on the same key already exists
// under a different name, so `yarn db:indexes` aborts against any database
// restored from production, where several indexes carry legacy upper-case
// names (COUNTRY_ONLY_1, DATE_1, "dashboard view_1_DATE_1").
//
// This only drops an index when its key matches one the script will recreate
// exactly — the index comes straight back under the expected name on the next
// `yarn db:indexes`, with the same key, so query plans do not change.
//
//   mongosh "mongodb://127.0.0.1:27117/?directConnection=true" \
//     --file infra/nectar/align-index-names.js
//
// Pass --eval 'const APPLY = false' before --file to list without dropping.
//
// The database requires authentication, and the host check below calls
// serverStatus, which readWrite does not grant. Connect as the admin user
// (amrnet_admin), not as amrnet_app.

const EXPECTED_HOST = 'amrnet-db-1';
const apply = typeof APPLY === 'undefined' ? true : APPLY;

let host;
try {
  host = db.serverStatus().host;
} catch (e) {
  print(
    'refusing to run: could not read serverStatus (' + (e.codeName || e.message) + ').\n' +
    'This check needs the admin user; amrnet_app only has readWrite. Reconnect\n' +
    'as amrnet_admin — see app_uri/admin_pass in ~/.mongo-credentials on amrnet-db-1.',
  );
  quit(1);
}
if (host !== EXPECTED_HOST) {
  print(`refusing to run: connected to '${host}', expected '${EXPECTED_HOST}'`);
  quit(1);
}

// Mirrors scripts/create-indexes.js. Keep the two in step.
const targets = {
  kpneumo: 'amrnetdb_kpneumo',
  decoli: 'amrnetdb_decoli',
  ecoli: 'amrnetdb_ecoli',
  shige: 'amrnetdb_shige',
  styphi: 'amrnetdb_styphi',
  ngono: 'amrnetdb_ngono',
  senterica: 'amrnetdb_senterica',
};

const wanted = {
  dash_genotype_country_date: { 'dashboard view': 1, GENOTYPE: 1, COUNTRY_ONLY: 1, DATE: 1 },
  dash_date: { 'dashboard view': 1, DATE: 1 },
  country_only_1: { COUNTRY_ONLY: 1 },
  genotype_1: { GENOTYPE: 1 },
  date_1: { DATE: 1 },
};

const key = (o) => JSON.stringify(o);
let dropped = 0;

print(`host: ${host}\n`);

for (const [dbName, collName] of Object.entries(targets)) {
  const coll = db.getSiblingDB(dbName)[collName];
  for (const ix of coll.getIndexes()) {
    if (ix.name === '_id_') continue;
    for (const [wantedName, wantedKey] of Object.entries(wanted)) {
      if (key(ix.key) !== key(wantedKey) || ix.name === wantedName) continue;
      const where = `${dbName}.${collName}`;
      if (apply) {
        coll.dropIndex(ix.name);
        print(`dropped  ${where.padEnd(32)} ${ix.name.padEnd(26)} -> ${wantedName}`);
      } else {
        print(`would drop  ${where.padEnd(32)} ${ix.name.padEnd(26)} -> ${wantedName}`);
      }
      dropped += 1;
    }
  }
}

print(`\n${apply ? 'dropped' : 'would drop'} ${dropped} index(es)`);
if (apply && dropped > 0) print('now run: yarn db:indexes');
