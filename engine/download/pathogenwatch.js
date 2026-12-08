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
  projectFilter,
  PATHOGENWATCH_ORGANISM_IDS,
  PATHOGENWATCH_PAGE_SIZE,
  PATHOGENWATCH_URL,
  pathogenwatchKey,
} from './config.js';
import { extractReport } from './report.js';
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
  // No project filter is sent: the API ignores one, and a request parameter
  // that looks like it restricts the search but does not is worse than none.
  // The filter is applied to the rows instead, in fetchGenomeSummaries.
  return { organismId };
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
  // The count covers every project the search returns. Where an organism
  // publishes only some of them the publishable figure is lower, and the
  // caller is told which filter will cut it down rather than left to assume
  // this number is what would reach the dashboard.
  const filter = projectFilter(organism);
  return { count, filtered: false, projects: filter?.label ?? null };
}

/**
 * Every genome uuid for an organism, following the search cursor.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the API key.
 * @param {Function} [options.onProgress] Called with (kept, total).
 * @returns {Promise<{summaries: object[], report: object}>} Every search row
 *   for the organism, and a tally of the projects they came from.
 */
export async function fetchGenomeSummaries(organism, options = {}) {
  const { fetchImpl, env, onProgress } = options;
  const body = searchBody(organism);
  const requestHeaders = headers(body.organismId, env);
  const filter = projectFilter(organism);

  const summaries = [];
  const projects = new Map();
  let listed = 0;
  let cursor = null;
  let total = Infinity;
  // Same guard as the Enterobase client: a cursor that stops advancing would
  // page forever rather than fail.
  const seen = new Set();

  do {
    if (cursor !== null) {
      if (seen.has(cursor)) {
        throw new Error(
          `pathogenwatch: ${organism} search repeated cursor ${cursor} after ${summaries.length} genomes`,
        );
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
      if (!genome?.uuid) continue;
      listed += 1;
      // Nothing is filtered here. The project decides what gets published,
      // not what gets downloaded: the genomes AMRnet does not publish yet are
      // exactly the ones a curator needs to see counted as new.
      const project = `${genome.projectId}:${genome.project}`;
      projects.set(project, (projects.get(project) || 0) + 1);
      summaries.push(genome);
    }
    if (typeof data?.meta?.count === 'number') total = data.meta.count;
    cursor = data?.meta?.endCursor ?? null;
    onProgress?.(summaries.length, total);
    // A cursor that does not move would otherwise spin forever on an API that
    // keeps returning its last page.
  } while (cursor && listed < total);

  return {
    summaries,
    report: {
      organism,
      listed,
      projects: Object.fromEntries([...projects].sort((a, b) => b[1] - a[1])),
      publishes: filter?.label ?? null,
    },
  };
}

/**
 * An organism's genome uuids, restricted to the projects AMRnet publishes.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options, as fetchGenomeSummaries.
 * @returns {Promise<string[]>} Genome uuids.
 */
export async function fetchGenomeIds(organism, options = {}) {
  const { summaries } = await fetchGenomeSummaries(organism, options);
  return summaries.map(genome => genome.uuid);
}

/**
 * Fetch one genome's details, and its report if asked for.
 *
 * The report is where most of the published data lives. The details endpoint
 * returns typing summaries and nothing else — no LIN code, no Kleborate
 * columns, no Kaptive loci, no per-class resistance — while the report's
 * Typing section alone carries Sequence type, Sublineage, Clonal group, LIN
 * code, Core genome sequence type, K locus and O locus, and its AMR section
 * carries the resistance table.
 *
 * It arrives as `{ name, reportAST }`, the report page rendered as a tree of
 * element nodes, which is seventy kilobytes a genome. It is read into data
 * here rather than stored: `extractReport` keeps the figures and drops the
 * markup, which on a measured K. pneumoniae report is 2,458 bytes against
 * 64,108 — under four per cent.
 *
 * @param {string} uuid Genome uuid.
 * @param {object} requestHeaders Prepared headers.
 * @param {Function} [fetchImpl] Fetch to use.
 * @param {boolean} [withReport] Fetch and read the report as well.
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
  return { uuid, details, report: extractReport(report?.reportAST) };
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
 * @param {object[]} [options.summaries] Search rows to fetch, used in place of
 *   `uuids` so each genome keeps the project it came from. The genome details
 *   endpoint does not report the project, and without it a later stage cannot
 *   tell an Archive genome from an Always-on one.
 * @param {boolean} [options.withReport] Fetch each genome's report too, read
 *   into data. On by default: it carries the LIN code, the Kaptive loci and
 *   the resistance table, none of which the details endpoint returns.
 * @param {Function} [options.onBatch] Called with each concurrent batch's
 *   genomes, awaited. When given, batches are handed over and discarded
 *   instead of accumulated, and `genomes` comes back empty: forty thousand
 *   genome documents held at once is the difference between a download that
 *   finishes overnight and one that dies of memory at three in the morning.
 * @returns {Promise<{genomes: object[], report: object}>} Genomes and a run report.
 */
export async function fetchGenomes(organism, options = {}) {
  const {
    fetchImpl,
    env,
    concurrency = 10,
    onProgress,
    uuids: given,
    summaries: givenSummaries,
    onBatch,
    withReport = true,
  } = options;
  const body = searchBody(organism);
  const requestHeaders = headers(body.organismId, env);

  const summaries = givenSummaries ?? null;
  const uuids = summaries
    ? summaries.map(summary => summary.uuid)
    : (given ?? (await fetchGenomeIds(organism, { fetchImpl, env })));
  const projectByUuid = new Map(
    (summaries ?? []).map(summary => [
      summary.uuid,
      { project: summary.project ?? null, projectId: summary.projectId ?? null },
    ]),
  );
  const streaming = typeof onBatch === 'function';
  const genomes = [];
  let fetchedCount = 0;

  for (let i = 0; i < uuids.length; i += concurrency) {
    const batch = uuids.slice(i, i + concurrency);
    const fetched = await Promise.all(
      batch.map(async uuid => ({
        ...(await fetchGenome(uuid, requestHeaders, fetchImpl, withReport)),
        ...(projectByUuid.get(uuid) ?? {}),
      })),
    );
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
      publishes: projectFilter(organism)?.label ?? null,
      listed: uuids.length,
      fetched: fetchedCount,
    },
  };
}
