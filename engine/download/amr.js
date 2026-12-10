/**
 * Read Enterobase's AMRFinderPlus calls off the API.
 *
 * `docs/decoli.rst` says AMRnet imports Enterobase's own AMR genotype calls,
 * and `/api/v2.0/{database}/AMRdata` is where they live. It is not in the
 * written documentation — the Swagger spec the API generates for itself is
 * the only place it is listed — which is why the ecoli and senterica
 * downloads carried no AMR at all and every resistance plot on those
 * dashboards read empty.
 *
 * A record is keyed by `assembly_barcode` and holds `amrfinder_results`: an
 * object of drug class to the determinants found, each determinant a name
 * (`gyrA_S83L`, `blaCTX-M-15`) mapped to AMRFinderPlus's own columns. The
 * dashboard wants one cell per class holding the determinant names separated
 * by ';' — see `extractQuinoloneMarkers` in client/src/util/quinoloneMarkers.js,
 * which splits on exactly that — so that is what this writes.
 *
 * At the time of writing: 499,411 records for ecoli, 889,271 for senterica.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fetchJson } from './http.js';
import { ENTEROBASE_URL, enterobaseToken } from './config.js';

/** Rows per request. 5,000 answers in about two seconds; 10,000 times out. */
export const AMR_PAGE_SIZE = 5000;

/** How determinants are joined in a class cell, per the dashboard's splitter. */
export const DETERMINANT_SEPARATOR = ';';

/**
 * The determinant names in one class, in the order the API lists them.
 *
 * @param {object} found The class's entry in `amrfinder_results`.
 * @returns {string} Names joined by ';', or '' when there are none.
 */
export function determinantsOf(found) {
  if (!found || typeof found !== 'object') return '';
  return Object.keys(found).join(DETERMINANT_SEPARATOR);
}

/**
 * One API record as the row the join writes.
 *
 * @param {object} record An AMRAnalysis entry.
 * @returns {{assembly: string, classes: object}|null} Null when it has no assembly to key on.
 */
export function amrRow(record) {
  const assembly = typeof record?.assembly_barcode === 'string' ? record.assembly_barcode.trim() : '';
  if (assembly === '') return null;

  const classes = {};
  for (const [drugClass, found] of Object.entries(record?.amrfinder_results ?? {})) {
    const determinants = determinantsOf(found);
    if (determinants !== '') classes[drugClass] = determinants;
  }
  return { assembly, classes };
}

/**
 * The record count the API reports, whatever it calls it.
 *
 * The key is spelled `total____records` today — four underscores — and it
 * sits on `links` beside `paging`, not inside it. Both are easy to get
 * subtly wrong into a silent null, so the name is matched, not quoted.
 *
 * @param {object} body A parsed AMRdata response.
 * @returns {number|null} The total, or null when the response does not say.
 */
export function totalRecords(body) {
  // It sits on `links`, beside `paging`, not inside it.
  const links = body?.links ?? {};
  const key = Object.keys(links).find(name => /^total_*records$/.test(name));
  const value = key ? links[key] : null;
  return Number.isFinite(value) ? value : null;
}

/**
 * Page through a database's AMR data, writing one JSONL row per assembly.
 *
 * @param {string} database 'ecoli' or 'senterica'.
 * @param {object} options Options.
 * @param {string} options.token The database's API token.
 * @param {string} options.file Where to write.
 * @param {number} [options.pageSize] Rows per request.
 * @param {number|null} [options.limit] Stop after this many records.
 * @param {Function} [options.onProgress] Progress reporter.
 * @returns {Promise<{written: number, total: number|null, classes: string[]}>} What was written.
 */
export async function downloadAmr(
  database,
  { token = enterobaseToken(database), file, pageSize = AMR_PAGE_SIZE, limit = null, onProgress = () => {} },
) {
  if (!token) throw new Error(`downloadAmr: no API token for '${database}'`);

  const headers = { Authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}` };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const stream = fs.createWriteStream(file);

  const classes = new Set();
  let written = 0;
  let total = null;
  let offset = 0;

  try {
    for (;;) {
      const url = `${ENTEROBASE_URL}/${database}/AMRdata?limit=${pageSize}&offset=${offset}`;
      const body = await fetchJson(url, { headers });

      total ??= totalRecords(body);
      const records = body?.AMRAnalysis ?? [];
      if (records.length === 0) break;

      for (const record of records) {
        const row = amrRow(record);
        if (!row) continue;
        for (const name of Object.keys(row.classes)) classes.add(name);
        if (!stream.write(`${JSON.stringify(row)}\n`)) {
          await new Promise(resolve => stream.once('drain', resolve));
        }
        written += 1;
      }

      offset += records.length;
      onProgress(
        `${database}: ${written.toLocaleString('en-GB')}${total ? `/${total.toLocaleString('en-GB')}` : ''} AMR records`,
      );

      if (limit && written >= limit) break;
      if (records.length < pageSize) break;
    }
  } finally {
    stream.end();
    await new Promise(resolve => stream.once('finish', resolve));
  }

  return { written, total, classes: [...classes].sort() };
}

/**
 * Read a written amr.jsonl back into a map.
 *
 * @param {string} file The file.
 * @returns {Promise<Map<string, object>|null>} Assembly barcode to class cells, or null when absent.
 */
export async function readAmrFile(file) {
  if (!fs.existsSync(file)) return null;

  const { readJsonl } = await import('./artifact.js');
  const out = new Map();
  for await (const row of readJsonl(file)) {
    if (row?.assembly) out.set(row.assembly, row.classes ?? {});
  }
  return out;
}

/**
 * Write each strain's class cells onto it.
 *
 * Keyed by the assembly, because that is what AMRFinderPlus ran on — a strain
 * with no assembly has no AMR call to attach, which is not the same as having
 * no resistance.
 *
 * Written to one `amr` property rather than spread across the strain, the
 * way pathovar.js writes `pathovar`: strainRow rebuilds the row from a fixed
 * set of columns, so anything spread onto the raw strain is dropped before
 * harmonise ever sees it.
 *
 * @param {object[]} strains Rows to modify.
 * @param {Map<string, object>} amr The map from readAmrFile.
 * @returns {number} How many strains were given AMR.
 */
export function attachAmr(strains, amr) {
  let attached = 0;
  for (const strain of strains) {
    const assembly = strain?.assembly_barcode;
    const classes = typeof assembly === 'string' ? amr.get(assembly.trim()) : null;
    if (!classes) continue;
    strain.amr = classes;
    attached += 1;
  }
  return attached;
}
