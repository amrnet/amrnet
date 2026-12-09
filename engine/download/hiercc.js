/**
 * Enterobase HierCC: the hierarchical clustering the collections are cut by.
 *
 * Two of the five Enterobase collections are defined by a clustering level
 * and cannot be built without one:
 *
 *   senterica   S. enterica subsp. enterica is HC2850 = 2 (docs/senterica.rst)
 *   shige       lineages are labelled by HC400 cluster (docs/shige.rst)
 *
 * straindata carries no HierCC at all, so before this the senterica
 * collection came out empty and 19,587 of every 30,000 Salmonella strains
 * landed in no collection. The clustering is not a property of the strain but
 * of its **cgMLST ST**, and it is served per ST:
 *
 *   GET /api/v2.0/{database}/{scheme}/sts?st_id=12196
 *     -> {"STs": [{"ST_id": "12196", "info": {
 *           "hierCC":   {"d0": "12196", ..., "d2850": "2"},
 *           "hierCCv0": {"d0": 12196, ..., "d2850": 2},
 *           "lin_code": "0-0-0-1-0-0-0-0-2-0-1-0-3"}}]}
 *
 * Measured against the live API on 9 December 2026:
 *
 *   - The scheme differs per database: Salmonella clusters under `cgMLST_v2`,
 *     E. coli under `cgMLST`. A database has one and not the other.
 *   - So do the levels. Salmonella has d150, d900, d2600 and d2850; E. coli
 *     has d1100, d1500 and d2350 and no d150. Nothing here assumes a fixed
 *     set: whatever the payload names is what comes back.
 *   - `st_id` takes a comma-separated list, and 500 ids in one request come
 *     back complete in about 700ms. The 1,129,729 distinct cgMLST STs across
 *     both downloads are therefore ~2,260 requests, not 1.1 million.
 *   - What ends a request is the **URL's length**, not the number of ids: 400
 *     E. coli ids answered at 3,389 characters and 500 failed with HTTP 400 at
 *     4,225, which is the usual 4KB request-line limit. The commas are left
 *     unencoded for the same reason — they are legal in a query string, and
 *     `%2C` makes every separator three times as long for nothing. Batches
 *     are therefore capped by length as well as by count, so a database whose
 *     ids run longer simply sends smaller batches instead of failing.
 *   - `hierCCv0` is the previous assignment and disagrees with `hierCC` —
 *     d2000 is 2 against 143 for ST 12196. `hierCC` is the current one and is
 *     the only one read here; both agree on the d2850 that decides senterica
 *     membership, but a future level might not.
 *   - The same payload carries `lin_code`, which is the `LINcode` the
 *     published E. coli and Shigella collections hold, so it is read too
 *     rather than fetched again later.
 *
 * Enterobase rate-limits with 429, which `fetchJson` already retries with
 * exponential backoff. Its own API notes
 * (enterobase.readthedocs.io/en/latest/api/about-the-api.html) go further and
 * ask for a pause of one to two seconds between requests, saying the API is
 * for small live queries rather than bulk dumps, so `HIERCC_PAUSE_MS` waits
 * between batches. Asking per ST would have made that pause unaffordable;
 * 500 ids per request makes 1.1 million STs about 2,260 polite requests.
 */

import { ENTEROBASE_URL, enterobaseToken } from './config.js';
import { fetchJson } from './http.js';

/** The cgMLST scheme each database clusters under. */
export const HIERCC_SCHEME = {
  senterica: 'cgMLST_v2',
  ecoli: 'cgMLST',
};

/**
 * How many STs to ask for at once.
 *
 * 500 is measured, not guessed: it answers in ~700ms with a 3,227-character
 * URL. `HIERCC_MAX_QUERY` is what actually bounds a batch.
 */
export const HIERCC_BATCH = 500;

/**
 * The longest `st_id` list to put in one URL, in characters.
 *
 * Enterobase answered 400 E. coli ids at 3,389 characters and refused 500 at
 * 4,225 with HTTP 400, so the wall is the 4KB request line. 3,500 leaves room
 * for the rest of the URL and the `limit` parameter.
 */
export const HIERCC_MAX_QUERY = 3500;

/**
 * How long to wait between requests, in milliseconds.
 *
 * Enterobase's API notes ask for one to two seconds. Nothing here needs to go
 * faster: the whole backfill is ~2,260 requests.
 */
export const HIERCC_PAUSE_MS = 1000;

/**
 * Split ST ids into batches that fit both limits.
 *
 * @param {string[]} stIds ST ids.
 * @param {object} [options] Options.
 * @param {number} [options.batchSize] Most ids per batch.
 * @param {number} [options.maxQueryLength] Most characters per `st_id` list.
 * @returns {string[][]} The batches, in order, none of them empty.
 */
export function hierccBatches(stIds, options = {}) {
  const { batchSize = HIERCC_BATCH, maxQueryLength = HIERCC_MAX_QUERY } = options;
  const batches = [];
  let batch = [];
  let length = 0;

  for (const id of stIds) {
    // +1 for the comma that will join it to the one before.
    const added = batch.length === 0 ? id.length : id.length + 1;
    if (batch.length > 0 && (batch.length >= batchSize || length + added > maxQueryLength)) {
      batches.push(batch);
      batch = [];
      length = 0;
    }
    batch.push(id);
    length += batch.length === 1 ? id.length : added;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/**
 * Basic auth headers for a database.
 *
 * @param {string} database Enterobase database name.
 * @param {object} [env] Environment holding the token.
 * @returns {object} Request headers.
 */
function headers(database, env) {
  const token = enterobaseToken(database, env);
  return {
    Accept: 'application/json',
    Authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}`,
  };
}

/**
 * A strain's cgMLST ST, which is what the clustering hangs off.
 *
 * @param {object} strain A straindata record.
 * @param {string} database Enterobase database name.
 * @returns {string|null} The ST id, or null where the strain has none.
 */
export function cgmlstSt(strain, database) {
  const scheme = HIERCC_SCHEME[database];
  if (!scheme) throw new Error(`hiercc: unknown database '${database}'`);
  const entries = Array.isArray(strain?.sts) ? strain.sts : [];
  const id = entries.find(entry => entry?.scheme_name === scheme)?.st_id;
  // Negative is Enterobase saying it assigned none, same as for an MLST ST.
  if (typeof id !== 'number' || !Number.isFinite(id) || id < 0) return null;
  return String(id);
}

/**
 * Every cgMLST ST a set of strains needs, without repeats.
 *
 * 828,353 Salmonella strains share 710,850 cgMLST STs and 479,752 E. coli
 * share 418,879, so asking per strain would be a third more requests than
 * asking per ST.
 *
 * @param {object[]} strains straindata records.
 * @param {string} database Enterobase database name.
 * @returns {string[]} The ST ids.
 */
export function stsToFetch(strains, database) {
  const ids = new Set();
  for (const strain of strains) {
    const id = cgmlstSt(strain, database);
    if (id !== null) ids.add(id);
  }
  return [...ids];
}

/**
 * The clustering for one ST, as the row columns want it.
 *
 * The `d` names are kept exactly as Enterobase sends them, because
 * `normaliseHcColumns` is what rewrites `d2850` to `HC2850` and it is the one
 * place that spelling is decided.
 *
 * @param {object} st One entry of the API's `STs` array.
 * @returns {object|null} `{ levels, linCode }`, or null without a clustering.
 */
export function readHierCC(st) {
  const hierCC = st?.info?.hierCC;
  if (!hierCC || typeof hierCC !== 'object') return null;

  const levels = {};
  for (const [level, value] of Object.entries(hierCC)) {
    if (!/^d\d+$/.test(level)) continue;
    levels[level] = value == null ? '' : String(value).trim();
  }

  const linCode = st?.info?.lin_code;
  return { levels, linCode: linCode == null ? '' : String(linCode).trim() };
}

/**
 * The URL for one batch of STs.
 *
 * The commas are not encoded: they are legal in a query string, and `%2C`
 * would make the URL a third longer against the 4KB limit for nothing.
 *
 * @param {string} database Enterobase database name.
 * @param {string} scheme The database's cgMLST scheme name.
 * @param {string[]} batch ST ids.
 * @returns {string} Absolute URL.
 */
export function hierccUrl(database, scheme, batch) {
  return `${ENTEROBASE_URL}/${database}/${scheme}/sts?st_id=${batch.join(',')}&limit=${batch.length}`;
}

/**
 * Fetch the clustering for a list of cgMLST STs.
 *
 * @param {string} database Enterobase database name.
 * @param {string[]} stIds ST ids, as `stsToFetch` gives them.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Injected fetch.
 * @param {object} [options.env] Environment holding the token.
 * @param {number} [options.batchSize] STs per request.
 * @param {number} [options.pauseMs] Wait between requests; 0 for tests.
 * @param {Function} [options.onBatch] Called with (fetched, total) per batch.
 * @returns {Promise<Map<string, object>>} ST id -> `{ levels, linCode }`.
 */
export async function fetchHierCC(database, stIds, options = {}) {
  const scheme = HIERCC_SCHEME[database];
  if (!scheme) throw new Error(`hiercc: unknown database '${database}'`);

  const { fetchImpl, env, batchSize, maxQueryLength, onBatch, pauseMs = HIERCC_PAUSE_MS } = options;
  const requestHeaders = headers(database, env);
  const clustering = new Map();
  const batches = hierccBatches(stIds, { batchSize, maxQueryLength });

  let fetched = 0;
  for (const [index, batch] of batches.entries()) {
    if (index > 0 && pauseMs > 0) await new Promise(resolve => setTimeout(resolve, pauseMs));
    const data = await fetchJson(hierccUrl(database, scheme, batch), {
      headers: requestHeaders,
      fetchImpl,
    });

    for (const st of data?.STs ?? []) {
      const id = st?.ST_id == null ? null : String(st.ST_id);
      if (id === null) continue;
      const read = readHierCC(st);
      if (read !== null) clustering.set(id, read);
    }

    fetched += batch.length;
    onBatch?.(fetched, stIds.length);
  }

  return clustering;
}

/**
 * Put a fetched clustering onto the strains it belongs to.
 *
 * Written onto the raw strain rather than into the row, so that stage 1 keeps
 * handing back one artifact per strain and `strainRow` stays pure: the row
 * columns are read out of it in harmonisation, with everything else.
 *
 * @param {object[]} strains straindata records, modified in place.
 * @param {string} database Enterobase database name.
 * @param {Map<string, object>} clustering From `fetchHierCC`.
 * @returns {number} How many strains got a clustering.
 */
export function attachHierCC(strains, database, clustering) {
  let attached = 0;
  for (const strain of strains) {
    const id = cgmlstSt(strain, database);
    if (id === null) continue;
    const read = clustering.get(id);
    if (!read) continue;
    strain.hierCC = read;
    attached += 1;
  }
  return attached;
}
