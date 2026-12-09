/**
 * Enterobase client: straindata for the Salmonella and E. coli databases.
 *
 * Shapes are taken from pf-webspyder's enterobase/enterobase_client.py, which
 * downloads from these endpoints today. Authentication is HTTP Basic with the
 * API token as the username and an empty password, which is what Enterobase
 * documents and what that client sends.
 *
 * Run against the live API on 9 December 2026: 828,353 Salmonella strains and
 * 479,752 E. coli, with no errors. What it hands back is the straindata record
 * as served, which is not the vocabulary the harmonisation rules read — see
 * ``strainRow`` in strains.js — and carries no HierCC, which ``hiercc.js``
 * fetches separately because two collections are cut by it.
 */

import { ENTEROBASE_DATABASE_CONFIG, ENTEROBASE_PAGE_SIZE, ENTEROBASE_URL, enterobaseToken } from './config.js';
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
 * Force a paging link onto https.
 *
 * Enterobase builds its `next` links with an http scheme even when the request
 * arrived over https. The server answers those with a 301 to https, and fetch
 * drops the Authorization header when a redirect changes origin, so the
 * redirected request arrives unauthenticated and comes back with no strains at
 * all. That reads as "the database ended here", which is how a resumed
 * download silently stops after one page.
 *
 * @param {string|null} url A link from the API.
 * @returns {string|null} The same link over https.
 */
function secure(url) {
  if (typeof url !== 'string') return null;
  return url.startsWith('http://') ? `https://${url.slice('http://'.length)}` : url;
}

/**
 * How many strains Enterobase holds for a database.
 *
 * Enterobase has no count endpoint. Its straindata response carries
 * `links.total____records` — four underscores — but that number counts the
 * whole database and ignores the `assembly_status` filter the request sent:
 * on 8 December 2026 Salmonella answered 3,383,844 while paging ran out of
 * assembled strains between offsets 600,000 and 700,000. Reporting it as the
 * upstream total would tell a curator there were two and a half million new
 * genomes waiting, every time.
 *
 * So the count stays null and the database total is reported beside it, named
 * for what it actually is. A null count is not a failure: the curation page
 * distinguishes "not checked" from a figure, so the card says it has never
 * been compared, which is true, instead of showing a number nobody verified.
 *
 * @param {string} database Enterobase database name.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding the token.
 * @returns {Promise<{count: number|null, reason: string|null, databaseTotal: number|null}>} The count, when there is one.
 */
export async function countStrains(database, options = {}) {
  const { fetchImpl, env } = options;
  const data = await fetchJson(straindataUrl(database, 1), {
    headers: headers(database, env),
    fetchImpl,
  });

  // Kept behind total____records in case a database or a later API version
  // answers with a figure that does respect the filter; none does today.
  const filteredTotal = data?.links?.paging?.total ?? data?.total_records ?? null;
  const databaseTotal = data?.links?.total____records ?? data?.links?.total ?? null;

  if (typeof filteredTotal === 'number') {
    return { count: filteredTotal, reason: null, databaseTotal };
  }
  if (typeof databaseTotal === 'number') {
    return {
      count: null,
      reason: `Enterobase only reports ${databaseTotal.toLocaleString('en-GB')} strains for the whole ${database} database, which ignores the assembly_status filter. Counting the assembled strains would require paging them all.`,
      databaseTotal,
    };
  }
  return {
    count: null,
    reason: 'Enterobase straindata returned no total; counting would require paging the whole database.',
    databaseTotal: null,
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
 * @param {string} [options.startUrl] Resume from this paging URL instead of
 *   the first page. The runner checkpoints the next link after every page, so
 *   a download interrupted at strain 300,000 resumes there rather than at one.
 * @param {Function} [options.onBatch] Called with each page's rows, awaited.
 *   When given, pages are handed over and discarded instead of accumulated,
 *   and `rows` comes back empty: a database of half a million strains does not
 *   fit in memory alongside the rest of a run, and a caller that writes each
 *   page to disk has no use for a second copy.
 * @returns {Promise<{rows: object[], report: object}>} Rows and a run report.
 */
export async function fetchStrainData(database, options = {}) {
  const { fetchImpl, env, pageSize = ENTEROBASE_PAGE_SIZE, maxRecords, onProgress, onBatch, startUrl } = options;
  const requestHeaders = headers(database, env);

  // Pages are kept only when nobody is taking them as they arrive.
  const streaming = typeof onBatch === 'function';
  const rows = [];
  let fetched = 0;
  let url = secure(startUrl) ?? straindataUrl(database, pageSize);
  let pages = 0;
  // A next link that points back at a page already fetched would otherwise
  // page forever, accumulating rows until the process runs out of memory.
  // Stopping short is recoverable; an OOM in the middle of a long download is
  // not, and it takes the reason for it with it.
  const seen = new Set();

  while (url) {
    if (seen.has(url)) {
      throw new Error(`enterobase: ${database} paging repeated ${url} after ${fetched} rows`);
    }
    seen.add(url);

    const data = await fetchJson(url, { headers: requestHeaders, fetchImpl });
    const batch = data?.straindata ?? {};
    const entries = Object.entries(batch);
    if (entries.length === 0) break;

    const batchRows = entries.map(([barcode, record]) => ({ ...record, _barcode: barcode }));
    fetched += batchRows.length;
    pages += 1;

    // The next link carries its own query string, so it is followed verbatim.
    const next = secure(data?.links?.paging?.next ?? null);

    // The next link goes to onBatch so a caller can checkpoint it alongside
    // the rows it has just written, leaving the two in step.
    if (streaming) {
      await onBatch(batchRows, { page: pages, fetched, next });
    } else {
      rows.push(...batchRows);
    }
    onProgress?.(fetched);

    if (maxRecords && fetched >= maxRecords) break;

    url = next;
  }

  return {
    rows,
    report: {
      database,
      source: 'enterobase',
      fetched,
      pages,
      truncated: Boolean(maxRecords && fetched >= maxRecords),
    },
  };
}
