/**
 * Read back what the download stage wrote.
 *
 * Stage 1 writes a database's strains or genomes to `rows.jsonl`, and for
 * Enterobase the clustering to `hiercc.jsonl` beside it. Every later stage
 * starts from those files, so reading them is one job in one place rather
 * than one per script.
 *
 * The files are streamed. `rows.jsonl` is hundreds of megabytes, past the
 * length a JavaScript string can hold, so reading one whole is not an option.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

import { attachHierCC } from './hiercc.js';
import { attachPathovar, readPathovarFile } from './pathovar.js';
import { attachAmr, readAmrFile } from './amr.js';
import { attachSeroped, readSeropedFile } from './seroped.js';
import { ENTEROBASE_DATABASES, ORGANISM_SOURCE } from '../harmonise/columns.js';
import { DROPS_FAILED_QC, projectFilter } from './config.js';
import { passedQc } from './pathogenwatch.js';

/** Where stage 1 writes, unless a caller says otherwise. */
export const DOWNLOAD_DIR = path.join(process.cwd(), 'data', 'downloads');

/**
 * Read a JSONL file one object at a time.
 *
 * A line that does not parse is skipped rather than thrown: an interrupted
 * download leaves a half-written last line, and that should not cost the
 * caller every row before it.
 *
 * @param {string} file Path to the file.
 * @yields {object} Each parsed line.
 */
export async function* readJsonl(file) {
  const stream = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of stream) {
    if (line.trim() === '') continue;
    try {
      yield JSON.parse(line);
    } catch {
      // A truncated final line.
    }
  }
}

/** Whether a target's download is on disk. */
export function hasDownload(target, { dir = DOWNLOAD_DIR } = {}) {
  return fs.existsSync(path.join(dir, target, 'rows.jsonl'));
}

/** Every target with a download on disk. */
export function downloadedTargets({ dir = DOWNLOAD_DIR } = {}) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && hasDownload(entry.name, { dir }))
    .map(entry => entry.name);
}

/** Whether a target is an Enterobase database, whose clustering lives apart. */
const isEnterobase = target => ORGANISM_SOURCE[target] === 'enterobase' || Boolean(ENTEROBASE_DATABASES[target]);

/**
 * Read the clustering fetched by scripts/fetch-hiercc.js, keyed by cgMLST ST.
 *
 * @param {string} target Database key.
 * @param {object} [options] Options.
 * @param {string} [options.dir] Download directory.
 * @returns {Promise<Map<string, object>|null>} The clustering, or null if none was fetched.
 */
export async function readClustering(target, { dir = DOWNLOAD_DIR } = {}) {
  const file = path.join(dir, target, 'hiercc.jsonl');
  if (!fs.existsSync(file)) return null;

  const clustering = new Map();
  for await (const entry of readJsonl(file)) {
    if (entry?.st == null) continue;
    clustering.set(String(entry.st), { levels: entry.levels ?? {}, linCode: entry.linCode ?? '' });
  }
  return clustering;
}

/**
 * Read a download, with its clustering attached.
 *
 * The rows come back as an array because the stages after this one need every
 * row at once: duplicate detection compares each row against all the others.
 *
 * @param {string} target Database or Pathogenwatch collection key.
 * @param {object} [options] Options.
 * @param {string} [options.dir] Download directory.
 * @param {number} [options.limit] Read at most this many publishable rows.
 * @param {Function} [options.onProgress] Called with a message as work proceeds.
 * @param {boolean} [options.unfiltered] Return every downloaded row, project and
 *   failed-QC genomes included. For counting what upstream holds, not for
 *   publishing.
 * @returns {Promise<{rows: object[], clustered: number|null, dropped: {otherProject: number, failedQc: number}}>}
 *   The rows, how many carry clustering, and what the filters removed.
 */
export async function readDownload(
  target,
  { dir = DOWNLOAD_DIR, limit = null, onProgress = () => {}, unfiltered = false } = {},
) {
  const file = path.join(dir, target, 'rows.jsonl');
  if (!fs.existsSync(file)) throw new Error(`readDownload: no download for '${target}' at ${file}`);

  // The two filters that decide what AMRnet publishes, applied here because
  // this is where a download is read for publishing. They used to live only in
  // download(), which scripts/download-genomes.js does not call — so neither
  // ran, and the 10 December publish put 621 Archive and 2,996 failed-QC
  // S. aureus genomes on the dashboard. The artifact itself still holds every
  // genome: that is what tells a curator how many are new, and `unfiltered`
  // is how a caller asks for them.
  const filter = unfiltered ? null : projectFilter(target);
  const dropsFailedQc = !unfiltered && Boolean(DROPS_FAILED_QC[target]);
  const dropped = { otherProject: 0, failedQc: 0 };

  const rows = [];
  for await (const row of readJsonl(file)) {
    // A row with no projectId means the search changed shape. Keeping it is
    // deliberate: dropping it would take genomes off the dashboard with
    // nothing to explain it.
    if (filter && typeof row?.projectId === 'number' && !filter.ids.includes(row.projectId)) {
      dropped.otherProject += 1;
      continue;
    }
    if (dropsFailedQc && !passedQc(row)) {
      dropped.failedQc += 1;
      continue;
    }
    rows.push(row);
    if (limit && rows.length >= limit) break;
  }
  onProgress(`${target}: ${rows.length.toLocaleString('en-GB')} rows read`);
  if (dropped.otherProject || dropped.failedQc) {
    onProgress(
      `${target}: dropped ${dropped.otherProject.toLocaleString('en-GB')} outside ${filter?.label ?? 'the published projects'}` +
        ` and ${dropped.failedQc.toLocaleString('en-GB')} that failed QC`,
    );
  }

  const { clustered } = await attachSideData(target, rows, { dir, onProgress });
  return { rows, clustered, dropped };
}

/**
 * Attach everything Enterobase keeps apart from the strain record.
 *
 * Four things the dashboard needs are not on the strain: the HierCC
 * clustering, which lives on the cgMLST ST; the Pathovar, which decides
 * decoli and the EIEC half of shige; the AMRFinderPlus calls, which every
 * resistance figure reads; and the O and H antigens behind two map views.
 * Each is fetched or harvested on its own and joined here.
 *
 * This used to live inside `readDownload`, which only the older
 * `scripts/download-genomes.js` path calls. `scripts/etl-run.js` builds its
 * artifact from `download()` instead, so none of these joins ever ran for it:
 * the ecoli artifact of 17 December 2026 carried no clustering, no Pathovar,
 * no AMR and no antigens, which is why `decoli` came out with zero rows.
 * Both paths now go through this.
 *
 * @param {string} target Database key, 'ecoli' or 'senterica'.
 * @param {object[]} rows Rows to modify in place.
 * @param {object} [options] Options.
 * @param {string} [options.dir] Download directory holding the side files.
 * @param {Function} [options.onProgress] Called with a message.
 * @returns {Promise<{clustered: number|null, pathovar: number|null, amr: number|null, antigens: number|null}>}
 *   How many rows each join reached. `null` means the source does not have
 *   that kind of data, or its file was not there to read.
 */
export async function attachSideData(target, rows, { dir = DOWNLOAD_DIR, onProgress = () => {} } = {}) {
  const none = { clustered: null, pathovar: null, amr: null, antigens: null };
  if (!isEnterobase(target)) return none;

  const clustering = await readClustering(target, { dir });
  if (!clustering) {
    onProgress(`${target}: no hiercc.jsonl — collections cut by HC levels will come out empty`);
    return { ...none, clustered: 0 };
  }

  const clustered = attachHierCC(rows, target, clustering);
  onProgress(`${target}: clustering on ${clustered.toLocaleString('en-GB')} of ${rows.length.toLocaleString('en-GB')}`);

  return {
    clustered,
    pathovar: await joinPathovar(target, rows, { dir, onProgress }),
    amr: await joinAmr(target, rows, { dir, onProgress }),
    antigens: await joinSeroped(target, rows, { dir, onProgress }),
  };
}

/**
 * Attach the O and H antigens, when seroped.tsv has been harvested.
 *
 * Only the E. coli database has them, and only the O prevalence and H
 * prevalence map views depend on them, so their absence is normal rather
 * than an error.
 */
async function joinSeroped(target, rows, { dir, onProgress }) {
  const antigens = await readSeropedFile(path.join(dir, target, 'seroped.tsv'));
  if (!antigens) {
    if (target === 'ecoli') onProgress(`${target}: no seroped.tsv — O and H prevalence will read empty`);
    return null;
  }
  const attached = attachSeroped(rows, antigens);
  onProgress(`${target}: antigens on ${attached.toLocaleString('en-GB')} of ${rows.length.toLocaleString('en-GB')}`);
  return attached;
}

/**
 * Attach Enterobase's AMRFinderPlus calls, when amr.jsonl has been fetched.
 *
 * Nothing else carries AMR for the Enterobase databases, so without this
 * every resistance figure on ecoli, decoli, shige, senterica and
 * sentericaints reads empty — which is how they were published until the
 * /AMRdata route was found. scripts/fetch-amr.js writes the file.
 */
async function joinAmr(target, rows, { dir, onProgress }) {
  const amr = await readAmrFile(path.join(dir, target, 'amr.jsonl'));
  if (!amr) {
    onProgress(`${target}: no amr.jsonl — every resistance figure will read empty (scripts/fetch-amr.js)`);
    return null;
  }
  const attached = attachAmr(rows, amr);
  onProgress(`${target}: AMR on ${attached.toLocaleString('en-GB')} of ${rows.length.toLocaleString('en-GB')}`);
  return attached;
}

/**
 * Attach the Pathovar, when an export has been read into pathovar.jsonl.
 *
 * Only the E. coli database has one, and only decoli and the EIEC half of
 * shige depend on it; its absence is normal rather than an error, so this
 * says so once and moves on.
 */
async function joinPathovar(target, rows, { dir, onProgress }) {
  const pathovars = await readPathovarFile(path.join(dir, target, 'pathovar.jsonl'));
  if (!pathovars) {
    if (target === 'ecoli') {
      onProgress(`${target}: no pathovar.jsonl — decoli will be empty and shige will hold no EIEC`);
    }
    return null;
  }
  const attached = attachPathovar(rows, pathovars);
  onProgress(`${target}: pathovar on ${attached.toLocaleString('en-GB')} of ${rows.length.toLocaleString('en-GB')}`);
  return attached;
}
