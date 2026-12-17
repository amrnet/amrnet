/**
 * Stage 1 of the ingestion engine: pull from upstream.
 *
 * Two things happen here, and they are deliberately separate:
 *
 *   countUpstream()  one cheap request, no genome data. This is what the
 *                    scheduled job runs so that a curator arriving at the page
 *                    already knows whether there is anything to do.
 *   download()       the real pull, which takes tens of minutes.
 *
 * Nothing in this module interprets what it downloads. Harmonisation is stage
 * 3 and stays pure, so that a cleaning bug never costs another download.
 */

import { ENTEROBASE_DATABASES, ORGANISM_SOURCE } from '../harmonise/columns.js';
import { attachSideData } from './artifact.js';
import { countStrains, fetchStrainData } from './enterobase.js';
import { DROPS_FAILED_QC, projectFilter } from './config.js';
import { countGenomes, fetchGenomes, passedQc } from './pathogenwatch.js';

/**
 * The Enterobase database an AMRnet collection is downloaded from.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {string} Enterobase database name.
 */
export function databaseFor(organism) {
  for (const [database, collections] of Object.entries(ENTEROBASE_DATABASES)) {
    if (collections.includes(organism)) return database;
  }
  throw new Error(`databaseFor: '${organism}' is not an Enterobase collection`);
}

/**
 * How much data is available upstream for an organism.
 *
 * The `scope` field is the important one. A Pathogenwatch download is one
 * organism, so its count can be compared against what is live. An Enterobase
 * download is a whole database that the catalogue stage later splits into
 * several AMRnet collections, so its count covers all of them at once and
 * subtracting one collection's live total from it is meaningless. The caller
 * is told which it has rather than left to assume.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options.
 * @param {Function} [options.fetchImpl] Fetch to use.
 * @param {object} [options.env] Environment holding credentials.
 * @returns {Promise<object>} An upstream_checks document, less the live count.
 */
export async function countUpstream(organism, options = {}) {
  const source = ORGANISM_SOURCE[organism];
  if (!source) {
    throw new Error(`countUpstream: unknown organism '${organism}'`);
  }

  const checkedAt = new Date();

  if (source === 'pathogenwatch') {
    const { count, filtered } = await countGenomes(organism, options);
    return {
      organism,
      source,
      checkedAt,
      upstreamCount: count,
      scope: 'collection',
      covers: [organism],
      // Counting happens before QC, which has no verified filter in the
      // search API. For K. pneumoniae the publishable figure is lower.
      approximate: Boolean(DROPS_FAILED_QC[organism]),
      note: DROPS_FAILED_QC[organism]
        ? 'Counted before the failed-QC filter, so the publishable total will be lower.'
        : filtered
          ? 'Counted within the projects AMRnet publishes.'
          : null,
    };
  }

  const database = databaseFor(organism);
  const { count, reason } = await countStrains(database, options);
  return {
    organism,
    source,
    database,
    checkedAt,
    upstreamCount: count,
    scope: 'database',
    covers: ENTEROBASE_DATABASES[database],
    approximate: true,
    note:
      reason ??
      `Counted across the whole ${database} database, which the catalogue stage splits into ${ENTEROBASE_DATABASES[database].join(', ')}.`,
  };
}

/**
 * Download an organism's upstream data.
 *
 * For Pathogenwatch organisms this is the genomes themselves. For Enterobase
 * it is the database's straindata, which covers every AMRnet collection that
 * database feeds — the catalogue stage does the splitting, so downloading per
 * collection would mean downloading the same rows several times.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [options] Options, passed through to the client.
 * @returns {Promise<{rows: object[], report: object}>} Raw rows and a report.
 */
export async function download(organism, options = {}) {
  const source = ORGANISM_SOURCE[organism];
  if (!source) {
    throw new Error(`download: unknown organism '${organism}'`);
  }

  if (source === 'enterobase') {
    const database = databaseFor(organism);
    const { rows, report } = await fetchStrainData(database, options);

    // The strain record is not the whole download. HierCC, the Pathovar, the
    // AMR calls and the O/H antigens each live apart and are joined on here.
    // Skipping this is what made the 17 December ecoli artifact useless:
    // decoli selects on the Pathovar, so with none attached it came out with
    // no rows at all, shige held no EIEC and every resistance figure was
    // empty. `attached` records what each join reached so the manifest says
    // so rather than leaving it to be noticed in the counts.
    const attached = await attachSideData(database, rows, options);
    return { rows, report: { ...report, organism, covers: ENTEROBASE_DATABASES[database], attached } };
  }

  const { genomes, report } = await fetchGenomes(organism, options);
  const filters = [];

  // Project first. Measured on 8 December 2026, every genome in the live
  // kpneumo, saureus and strepneumo collections sits in Pathogenwatch's
  // Archive project, and Always-on holds between fifty-two and seventy
  // thousand names apiece that AMRnet has never published. Downloading keeps
  // all of them, because that is what tells a curator how many are new; this
  // is where the ones AMRnet publishes are selected.
  const filter = projectFilter(organism);
  let rows = genomes;
  let otherProject = 0;
  if (filter) {
    const kept = rows.filter(genome => typeof genome.projectId !== 'number' || filter.ids.includes(genome.projectId));
    otherProject = rows.length - kept.length;
    rows = kept;
    filters.push(filter.label);
  }

  if (!DROPS_FAILED_QC[organism]) {
    return { rows, report: { ...report, failedQc: 0, otherProject, filters } };
  }

  // The filter pf-webspyder never applied. Doing it here, on the downloaded
  // record, rather than in the search means the raw artifact still holds every
  // genome — the exclusion is a decision this stage records, not data thrown
  // away before anybody can audit it.
  const passed = rows.filter(passedQc);
  filters.push('QC: Passed');
  return {
    rows: passed,
    report: {
      ...report,
      otherProject,
      failedQc: rows.length - passed.length,
      filters,
    },
  };
}

export { countGenomes, fetchGenomeIds, fetchGenomes, passedQc } from './pathogenwatch.js';
export { countStrains, fetchStrainData } from './enterobase.js';
