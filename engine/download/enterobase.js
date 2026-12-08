/**
 * Enterobase client: straindata for the Salmonella and E. coli databases.
 *
 * Shapes are taken from pf-webspyder's enterobase/enterobase_client.py, which
 * downloads from these endpoints today. Authentication is HTTP Basic with the
 * API token as the username and an empty password, which is what Enterobase
 * documents and what that client sends.
 *
 * .. warning::
 *
 *    Like the Pathogenwatch client, this has not been run against the live
 *    API: no Enterobase token was available. Confirm a real response before
 *    trusting a published figure.
 */

import {
  ENTEROBASE_DATABASE_CONFIG,
  ENTEROBASE_PAGE_SIZE,
  ENTEROBASE_URL,
  enterobaseToken,
} from './config.js';
import { fetchJson } from './http.js';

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
 * The first straindata URL for a database.
 *
 * @param {string} database Enterobase database name.
 * @param {number} limit Page size.
 * @returns {string} Absolute URL.
 */
function straindataUrl(database, limit) {
  const config = ENTEROBASE_DATABASE_CONFIG[database];
  if (!config) {
    throw new Error(`enterobase: unknown database '${database}'`);
  }
  const query = new URLSearchParams({ assembly_status: config.assemblyStatus, limit: String(limit) });
  return `${ENTEROBASE_URL}/${database}/straindata?${query}`;
}

/**
 * How many strains Enterobase holds for a database.
 *
 * Enterobase has no documented count endpoint, and the straindata response
 * carries no total in any shape pf-webspyder reads. Rather than guess at a
 * field name or page through hundreds of thousands of records to arrive at a
 * number, this asks for one record and reports whatever total the response
 * offers — and says plainly when there is none.
 *
 * A null count is not a failure. The curation page already distinguishes "not
 * checked" from a figure, so an unavailable count leaves the card saying it
 * has never been compared, which is true, instead of showing a number nobody
 * verified.
 *
 * @param {string} database Enterobase database name.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the token.
 * @returns {Promise<{count: number|null, reason: string|null}>} The total, when the API gives one.
 */
export async function countStrains(database, options = {}) {
  const { fetchImpl, env } = options;
  const data = await fetchJson(straindataUrl(database, 1), {
    headers: headers(database, env),
    fetchImpl,
  });

  // Every field Enterobase has been seen to use for a total, in order. If none
  // is present the caller is told why, rather than receiving a zero.
  const total = data?.links?.paging?.total ?? data?.links?.total ?? data?.total_records ?? data?.total ?? null;

  if (typeof total === 'number') {
    return { count: total, reason: null };
  }
  return {
    count: null,
    reason: 'Enterobase straindata returned no total; counting would require paging the whole database.',
  };
}

/**
 * Download a database's straindata, following the paging links.
 *
 * Returns rows rather than the barcode-keyed object the API sends, because
 * every later stage works on rows. The barcode is kept on each row as
 * `_barcode`, matching what pf-webspyder writes to its JSONL.
 *
 * @param {string} database Enterobase database name.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the token.
 * @param {number} [options.pageSize] Records per page.
 * @param {number} [options.maxRecords] Stop after this many, for a smoke test.
 * @param {Function} [options.onProgress] Called with (fetched).
 * @returns {Promise<{rows: object[], report: object}>} Rows and a run report.
 */
export async function fetchStrainData(database, options = {}) {
  const { fetchImpl, env, pageSize = ENTEROBASE_PAGE_SIZE, maxRecords, onProgress } = options;
  const requestHeaders = headers(database, env);

  const rows = [];
  let url = straindataUrl(database, pageSize);
  let pages = 0;
  // A next link that points back at a page already fetched would otherwise
  // page forever, accumulating rows until the process runs out of memory.
  // Stopping short is recoverable; an OOM in the middle of a long download is
  // not, and it takes the reason for it with it.
  const seen = new Set();

  while (url) {
    if (seen.has(url)) {
      throw new Error(`enterobase: ${database} paging repeated ${url} after ${rows.length} rows`);
    }
    seen.add(url);

    const data = await fetchJson(url, { headers: requestHeaders, fetchImpl });
    const batch = data?.straindata ?? {};
    const entries = Object.entries(batch);
    if (entries.length === 0) break;

    for (const [barcode, record] of entries) {
      rows.push({ ...record, _barcode: barcode });
    }
    pages += 1;
    onProgress?.(rows.length);

    if (maxRecords && rows.length >= maxRecords) break;

    // The next link carries its own query string, so it is followed verbatim.
    url = data?.links?.paging?.next ?? null;
  }

  return {
    rows,
    report: {
      database,
      source: 'enterobase',
      fetched: rows.length,
      pages,
      truncated: Boolean(maxRecords && rows.length >= maxRecords),
    },
  };
}
