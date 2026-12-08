/**
 * Pathogenwatch client: counting, listing and fetching genomes.
 *
 * Covers S. Typhi, K. pneumoniae, N. gonorrhoeae, S. aureus and
 * S. pneumoniae. The endpoint shapes are taken from pf-webspyder's scraper.py,
 * which downloads from these endpoints today.
 *
 * .. warning::
 *
 *    Nothing here has been run against the live API. The Pathogenwatch key in
 *    pf-webspyder is compromised and awaiting rotation, so these clients were
 *    written against the request and response shapes that scraper.py relies
 *    on, and tested against recorded shapes rather than the service. Confirm a
 *    real response before trusting a published figure.
 */

import {
  PATHOGENWATCH_FOLDERS,
  PATHOGENWATCH_ORGANISM_IDS,
  PATHOGENWATCH_PAGE_SIZE,
  PATHOGENWATCH_URL,
  pathogenwatchKey,
} from './config.js';
import { fetchJson } from './http.js';

/**
 * Headers Pathogenwatch expects.
 *
 * The Referer is not decoration: scraper.py sends it and the API is served
 * from the same app as the website, so it is kept rather than discovered to be
 * load-bearing during a production run.
 *
 * @param {string} organismId Numeric Pathogenwatch organism id.
 * @param {object} [env] Environment holding the API key.
 * @returns {object} Request headers.
 */
function headers(organismId, env) {
  return {
    Accept: 'application/json',
    'X-API-Key': pathogenwatchKey(env),
    Referer: `${PATHOGENWATCH_URL}/genomes?organismId=${organismId}`,
  };
}

/**
 * The search body for an organism, including its folder filter if it has one.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {object} Request body for /api/search/genomes.
 */
function searchBody(organism) {
  const organismId = PATHOGENWATCH_ORGANISM_IDS[organism];
  if (!organismId) {
    throw new Error(`pathogenwatch: '${organism}' is not downloaded from Pathogenwatch`);
  }
  const body = { organismId };
  const folders = PATHOGENWATCH_FOLDERS[organism];
  if (folders) body.folders = folders;
  return body;
}

/**
 * How many genomes Pathogenwatch holds for an organism.
 *
 * This is the cheap check the scheduled job runs: one request, reading the
 * total the first page of a search reports, with no genome data transferred.
 *
 * The number counts what the folder filter selects, before QC. For
 * K. pneumoniae the published figure will be smaller, because failed-QC
 * genomes are dropped during the download and there is no verified way to
 * express that filter in the search. The curation page is told as much, so it
 * can present this as what is available upstream rather than as what would be
 * published.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the API key.
 * @returns {Promise<{count: number, filtered: boolean}>} The upstream total.
 */
export async function countGenomes(organism, options = {}) {
  const { fetchImpl, env } = options;
  const body = searchBody(organism);
  const data = await fetchJson(`${PATHOGENWATCH_URL}/api/search/genomes?limit=1`, {
    method: 'POST',
    headers: headers(body.organismId, env),
    body,
    fetchImpl,
  });

  const count = data?.meta?.count;
  if (typeof count !== 'number') {
    throw new Error(`pathogenwatch: ${organism} search returned no meta.count`);
  }
  return { count, filtered: Boolean(body.folders) };
}

/**
 * Every genome uuid for an organism, following the search cursor.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the API key.
 * @param {Function} [options.onProgress] Called with (fetched, total).
 * @returns {Promise<string[]>} Genome uuids.
 */
export async function fetchGenomeIds(organism, options = {}) {
  const { fetchImpl, env, onProgress } = options;
  const body = searchBody(organism);
  const requestHeaders = headers(body.organismId, env);

  const uuids = [];
  let cursor = null;
  let total = Infinity;
  // Same guard as the Enterobase client: a cursor that stops advancing would
  // page forever rather than fail.
  const seen = new Set();

  do {
    if (cursor !== null) {
      if (seen.has(cursor)) {
        throw new Error(`pathogenwatch: ${organism} search repeated cursor ${cursor} after ${uuids.length} genomes`);
      }
      seen.add(cursor);
    }

    const query = new URLSearchParams({ limit: String(PATHOGENWATCH_PAGE_SIZE) });
    if (cursor) query.set('after', cursor);

    const data = await fetchJson(`${PATHOGENWATCH_URL}/api/search/genomes?${query}`, {
      method: 'POST',
      headers: requestHeaders,
      body,
      fetchImpl,
    });

    const genomes = data?.genomes ?? [];
    if (genomes.length === 0) break;

    for (const genome of genomes) {
      if (genome?.uuid) uuids.push(genome.uuid);
    }
    if (typeof data?.meta?.count === 'number') total = data.meta.count;
    cursor = data?.meta?.endCursor ?? null;
    onProgress?.(uuids.length, total);
    // A cursor that does not move would otherwise spin forever on an API that
    // keeps returning its last page.
  } while (cursor && uuids.length < total);

  return uuids;
}

/**
 * Fetch one genome's details, and its report if asked for.
 *
 * The report endpoint returns `{ name, reportAST }`, and reportAST is the
 * rendered markup of the AST report page — a tree of `{ type: 'element',
 * tagName, properties, children }`. Measured on 8 December 2026 it was 69,657
 * of a genome's 70,908 bytes: ninety-eight per cent of the download is
 * presentation that nothing in the engine reads. Over the three Pathogenwatch
 * organisms that is some twenty gigabytes, and it doubles the number of
 * requests made to somebody else's API.
 *
 * So it is not fetched unless a caller asks. QC still works: `details.qc` is
 * a boolean on every genome measured, and passedQc reads it first.
 *
 * @param {string} uuid Genome uuid.
 * @param {object} requestHeaders Prepared headers.
 * @param {Function} [fetchImpl] Fetch to use.
 * @param {boolean} [withReport] Fetch the report as well.
 * @returns {Promise<{uuid: string, details: object, report: object|null}>} The genome.
 */
async function fetchGenome(uuid, requestHeaders, fetchImpl, withReport) {
  const detailsUrl = `${PATHOGENWATCH_URL}/api/genomes/details?id=${encodeURIComponent(uuid)}`;
  if (!withReport) {
    return { uuid, details: await fetchJson(detailsUrl, { headers: requestHeaders, fetchImpl }), report: null };
  }
  const [details, report] = await Promise.all([
    fetchJson(detailsUrl, { headers: requestHeaders, fetchImpl }),
    fetchJson(`${PATHOGENWATCH_URL}/api/genomes/report?id=${encodeURIComponent(uuid)}`, {
      headers: requestHeaders,
      fetchImpl,
    }),
  ]);
  return { uuid, details, report };
}

/**
 * Whether a genome passed upstream QC.
 *
 * scraper.py reads this two ways — a boolean `details.qc`, and a "Passed" /
 * "Failed" string in the report's "QC & Stats" section — so both are accepted.
 * A genome whose QC cannot be determined is treated as *not* passing, so a
 * shape change upstream shows up as genomes going missing rather than as
 * failed-QC genomes quietly reaching the dashboard.
 *
 * @param {object} genome A genome from fetchGenomes.
 * @returns {boolean} True when QC passed.
 */
export function passedQc(genome) {
  const flag = genome?.details?.qc;
  if (typeof flag === 'boolean') return flag;
  const text = genome?.report?.qc ?? genome?.details?.QC ?? genome?.report?.QC;
  return typeof text === 'string' && text.toLowerCase() === 'passed';
}

/**
 * Download an organism's genomes from Pathogenwatch.
 *
 * Requests run in small concurrent batches: scraper.py uses ten, and the API
 * is somebody else's service, so this does not go faster than the tool that
 * already runs against it in production.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the API key.
 * @param {number} [options.concurrency] Parallel genome fetches.
 * @param {Function} [options.onProgress] Called with (fetched, total).
 * @param {string[]} [options.uuids] Skip the search and fetch these.
 * @param {boolean} [options.withReport] Fetch each genome's AST report too.
 *   Off by default: it is rendered markup the engine does not read, and it is
 *   ninety-eight per cent of the bytes.
 * @param {Function} [options.onBatch] Called with each concurrent batch's
 *   genomes, awaited. When given, batches are handed over and discarded
 *   instead of accumulated, and `genomes` comes back empty: forty thousand
 *   genome documents held at once is the difference between a download that
 *   finishes overnight and one that dies of memory at three in the morning.
 * @returns {Promise<{genomes: object[], report: object}>} Genomes and a run report.
 */
export async function fetchGenomes(organism, options = {}) {
  const { fetchImpl, env, concurrency = 10, onProgress, uuids: given, onBatch, withReport = false } = options;
  const body = searchBody(organism);
  const requestHeaders = headers(body.organismId, env);

  const uuids = given ?? (await fetchGenomeIds(organism, { fetchImpl, env }));
  const streaming = typeof onBatch === 'function';
  const genomes = [];
  let fetchedCount = 0;

  for (let i = 0; i < uuids.length; i += concurrency) {
    const batch = uuids.slice(i, i + concurrency);
    const fetched = await Promise.all(batch.map(uuid => fetchGenome(uuid, requestHeaders, fetchImpl, withReport)));
    fetchedCount += fetched.length;
    if (streaming) {
      await onBatch(fetched, { fetched: fetchedCount, total: uuids.length });
    } else {
      genomes.push(...fetched);
    }
    onProgress?.(fetchedCount, uuids.length);
  }

  return {
    genomes,
    report: {
      organism,
      source: 'pathogenwatch',
      organismId: body.organismId,
      folders: body.folders ?? null,
      listed: uuids.length,
      fetched: fetchedCount,
    },
  };
}
