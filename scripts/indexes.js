// Index reconciliation for scripts/create-indexes.js.
//
// MongoDB refuses `createIndex` when an index on the same key already exists
// under a different name ("Index already exists with a different name:
// COUNTRY_ONLY_1"), so a run against a database restored from production — where
// several indexes carry legacy names — used to abort. `ensureIndexes` drops the
// differently named index first and recreates it under the name the app expects,
// which makes the run idempotent and safe to repeat.

// The argument parsing and host check below live here, rather than in
// create-indexes.js, only so the tests can reach them: importing
// create-indexes.js pulls in config/db.js, which needs MONGODB_URI.

/** What `--expect-host` was given, or null. Throws on anything unexpected. */
export function parseArgs(argv) {
  let expectHost = null;

  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at];
    const [flag, inlineValue] = arg.startsWith('--expect-host=') ? arg.split(/=(.*)/s) : [arg, undefined];

    if (flag !== '--expect-host') {
      throw new Error(`unknown argument: ${arg}\nusage: yarn db:indexes [--expect-host <hostname>]`);
    }

    expectHost = inlineValue === undefined ? argv[(at += 1)] : inlineValue;
    if (!expectHost) throw new Error('--expect-host needs a hostname, e.g. --expect-host amrnet-db-1');
  }

  return { expectHost };
}

/**
 * Whether the host `serverStatus` reports is the one that was asked for.
 * The field is a bare hostname on a standalone and `hostname:port` elsewhere,
 * so an expected bare hostname matches either shape.
 */
export const hostMatches = (actual, expected) =>
  actual === expected || (!expected.includes(':') && String(actual).split(':')[0] === expected);

/**
 * The host the connected client is actually talking to.
 * `serverStatus` needs more than `readWrite`, so this throws for an
 * application user — refuse rather than run unverified.
 */
export async function readServerHost(client) {
  try {
    const status = await client.db('admin').command({ serverStatus: 1 });
    if (!status?.host) throw new Error('serverStatus returned no host');
    return status.host;
  } catch (err) {
    throw new Error(
      `could not read serverStatus to check the host (${err.codeName ?? err.message}). ` +
        'This needs a user with clusterMonitor, such as amrnet_admin; readWrite is not enough.',
    );
  }
}

/** Collections to optimize. */
export const TARGETS = [
  { db: 'kpneumo', collection: 'amrnetdb_kpneumo' },
  { db: 'decoli', collection: 'amrnetdb_decoli' },
  { db: 'ecoli', collection: 'amrnetdb_ecoli' },
  { db: 'shige', collection: 'amrnetdb_shige' },
  { db: 'styphi', collection: 'amrnetdb_styphi' },
  { db: 'ngono', collection: 'amrnetdb_ngono' },
  { db: 'senterica', collection: 'amrnetdb_senterica' },
  { db: 'sentericaints', collection: 'amrnetdb_ints' },
];

/** Indexes wanted on every dashboard collection. */
export const DASHBOARD_INDEXES = [
  // Compound index for the genotype/country breakdown pipelines.
  // Used by /api/agg/:organism/genotypes and the per-year genotype
  // breakdown stage of /yearly.
  {
    name: 'dash_genotype_country_date',
    key: { 'dashboard view': 1, GENOTYPE: 1, COUNTRY_ONLY: 1, DATE: 1 },
  },
  // Compound index for the yearly aggregation. The leading
  // `dashboard view: 'include'` equality + DATE range cover the
  // hot $match for /api/agg/:organism/yearly without forcing a
  // FETCH-back to filter out the 71% of rows marked 'exclude'.
  //
  // That only holds while the date filter is a plain range on DATE. It was
  // untrue for a year: buildMatchStage wrapped the bound in `$convert` inside
  // `$expr`, which no index can serve as a range, so this index existed and
  // every dated query scanned the collection anyway. See dateRange() in
  // routes/api/aggregations.js before changing that filter.
  { name: 'dash_date', key: { 'dashboard view': 1, DATE: 1 } },
  // Helpful single-field indexes used in aggregations/filters
  { name: 'country_only_1', key: { COUNTRY_ONLY: 1 } },
  { name: 'genotype_1', key: { GENOTYPE: 1 } },
  { name: 'date_1', key: { DATE: 1 } },
];

/** Index wanted on the iNTS lookup collection ($lookup joins on NAME). */
export const LOOKUP_INDEXES = [{ name: 'name_1_lookup', key: { NAME: 1 } }];

const normaliseKey = key =>
  Object.entries(key ?? {}).map(([field, direction]) => [
    field,
    typeof direction === 'number' ? direction : String(direction),
  ]);

/**
 * Compare two index keys. Field order matters for compound indexes, so this is
 * an ordered comparison, not a set comparison.
 */
export const sameKey = (a, b) => JSON.stringify(normaliseKey(a)) === JSON.stringify(normaliseKey(b));

/**
 * Names of existing indexes that hold `spec`'s key under a different name.
 * These are what blocks `createIndex`.
 *
 * @param {Array<{name: string, key: object}>} existing output of listIndexes()
 * @param {{name: string, key: object}} spec the index the app wants
 * @returns {string[]}
 */
export const renamedIndexes = (existing, spec) =>
  existing
    .filter(index => index.name !== '_id_' && index.name !== spec.name && sameKey(index.key, spec.key))
    .map(index => index.name);

const listExistingIndexes = async coll => {
  try {
    return await coll.listIndexes().toArray();
  } catch (err) {
    // NamespaceNotFound: the collection does not exist yet, so nothing to
    // reconcile — createIndex will create both it and the index.
    if (err?.code === 26 || /ns does not exist|NamespaceNotFound/i.test(err?.message ?? '')) return [];
    throw err;
  }
};

/**
 * Ensure every spec exists under its expected name, dropping any index that
 * holds the same key under a different name first.
 *
 * @returns {Promise<{created: string[], dropped: string[], failed: Array<{name: string, error: string}>}>}
 */
export async function ensureIndexes(coll, specs, log = () => {}) {
  const existing = await listExistingIndexes(coll);
  const result = { created: [], dropped: [], failed: [] };

  for (const spec of specs) {
    try {
      for (const staleName of renamedIndexes(existing, spec)) {
        await coll.dropIndex(staleName);
        result.dropped.push(staleName);
        log(`  ℹ️  dropped ${staleName} (same key, legacy name) -> ${spec.name}`);
      }
      await coll.createIndex(spec.key, { name: spec.name });
      result.created.push(spec.name);
    } catch (err) {
      result.failed.push({ name: spec.name, error: err?.message ?? String(err) });
      log(`  ⚠️  could not ensure ${spec.name}: ${err?.message ?? err}`);
    }
  }

  return result;
}

/**
 * Ensure the wanted indexes on every target collection. A collection that
 * fails is reported and the run carries on with the next one.
 *
 * @returns {Promise<Array<{db: string, collection: string, name: string, error: string}>>} failures
 */
export async function createIndexes(client, log = console.log, targets = TARGETS) {
  const failures = [];

  for (const { db, collection } of targets) {
    log(`\nOptimizing indexes for ${db}.${collection} ...`);

    try {
      const coll = client.db(db).collection(collection);
      // sentericaints is the lookup side of the iNTS $lookup, not a dashboard
      // collection, so it only needs the join key indexed.
      const specs = db === 'sentericaints' ? LOOKUP_INDEXES : DASHBOARD_INDEXES;
      const { failed } = await ensureIndexes(coll, specs, log);
      for (const failure of failed) failures.push({ db, collection, ...failure });
      if (failed.length === 0) log(`✅ Indexes ensured for ${db}.${collection}`);
    } catch (err) {
      // One unreachable or unreadable collection must not stop the others.
      failures.push({ db, collection, name: '*', error: err?.message ?? String(err) });
      log(`❌ Could not optimize ${db}.${collection}: ${err?.message ?? err}`);
    }
  }

  return failures;
}
