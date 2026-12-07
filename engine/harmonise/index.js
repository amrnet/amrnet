/**
 * Stage 3 of the ingestion engine: harmonisation.
 *
 * Raw rows in, cleaned rows plus an exclusion report out. Pure — no network,
 * no database, no clock unless you pass one — so it can run as a dry run
 * against a downloaded artifact to tell a curator what an update would do
 * before anything is published. That dry run is what fills the "604 ready to
 * publish, 55 would be excluded" figures on the curation page.
 *
 * See docs/ingestion-engine.rst for where this sits in the pipeline, and
 * rules.js for the rules themselves.
 *
 * @example
 * const { rows, report } = harmonise(parsedTsv, { organism: 'kpneumo' });
 * report.excluded;    // 55
 * report.exclusions;  // [{ id, label, count }, ...]
 */

import { createHash } from 'node:crypto';
import { AMRNET_FIELDS, ORGANISM_SOURCE, columnsFor } from './columns.js';
import { lineageForHc150 } from './lineages.js';
import { normaliseHcColumns, parseCollectionDate, validatorsFor } from './rules.js';
import { getCountryDisplayName } from '../../shared/countryNames.js';

const str = value => (value == null ? '' : String(value).trim());

/**
 * A stable identifier for a genome.
 *
 * Derived from the organism and the sample accession rather than generated,
 * so that a genome keeps the same id across re-runs and across published
 * versions — otherwise every update would look like a complete replacement
 * and rollback could not line versions up. 24 hex characters, so it can be
 * used directly as a MongoDB _id.
 *
 * @param {string} organism AMRnet collection key.
 * @param {string} accession Sample accession.
 * @returns {string} 24-character hex id.
 */
export function amrnetId(organism, accession) {
  return createHash('sha1').update(`${organism}:${accession}`).digest('hex').slice(0, 24);
}

/**
 * Find the rows that repeat an earlier row's sample accession.
 *
 * The board records that accessions collide and that duplicates should be
 * flagged rather than deleted. Which copy to keep is not settled: pf-webspyder
 * keeps the best N50, which is not available here, so this keeps the first
 * occurrence. Revisit once the assembly metrics are part of the artifact.
 *
 * @param {object[]} rows Rows to scan.
 * @param {object} columns Column map.
 * @returns {Set<object>} The rows that are duplicates of an earlier one.
 */
function findDuplicates(rows, columns) {
  const seen = new Set();
  const duplicates = new Set();
  for (const row of rows) {
    const accession = str(row[columns.accession]);
    if (accession === '') continue; // a blank accession is not a duplicate
    if (seen.has(accession)) {
      duplicates.add(row);
    } else {
      seen.add(accession);
    }
  }
  return duplicates;
}

/**
 * Count values into a sorted [{ key, count }] list.
 *
 * @param {object[]} rows Rows to count.
 * @param {Function} pick Value accessor.
 * @param {string} keyName Name of the key field in the output.
 * @returns {object[]} Descending by count.
 */
function tally(rows, pick, keyName) {
  const counts = new Map();
  for (const row of rows) {
    const key = pick(row);
    if (key === null || key === '') continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ [keyName]: key, count }))
    .sort((a, b) => b.count - a.count || String(a[keyName]).localeCompare(String(b[keyName])));
}

/**
 * Harmonise a set of raw upstream rows.
 *
 * Every input row comes back, in order. Rows that fail a rule are not dropped:
 * they carry `amrnet_dashboard_view: 'Exclude'` and an `amrnet_exclusions`
 * array naming the rules they failed, so the curator can see and download them.
 *
 * @param {object[]} rawRows Parsed upstream rows. Not modified.
 * @param {object} options Options.
 * @param {string} options.organism AMRnet collection key.
 * @param {object} [options.columns] Column overrides, see columns.js.
 * @param {number} [options.maxYear] Latest plausible collection year.
 * @returns {{rows: object[], report: object}} Cleaned rows and the dry-run report.
 */
export function harmonise(rawRows, { organism, columns: overrides, maxYear } = {}) {
  if (!organism) {
    throw new Error('harmonise: an organism is required');
  }
  const columns = columnsFor(organism, overrides);
  const validators = validatorsFor(organism);
  const latestYear = maxYear ?? new Date().getUTCFullYear() + 1;

  // Copy before touching anything: the caller's artifact stays as downloaded.
  const rows = rawRows.map(row => ({ ...row }));
  const duplicates = findDuplicates(rows, columns);
  const context = { columns, duplicates, maxYear: latestYear };

  const exclusionCounts = new Map(validators.map(rule => [rule.id, 0]));

  for (const row of rows) {
    normaliseHcColumns(row);

    const rawCountry = str(row[columns.country]);
    const { year, month, day } = parseCollectionDate(row[columns.collectionDate], latestYear);

    const failures = [];
    for (const rule of validators) {
      const reason = rule.evaluate(row, context);
      if (reason) {
        failures.push({ id: rule.id, label: rule.label, reason });
        exclusionCounts.set(rule.id, exclusionCounts.get(rule.id) + 1);
      }
    }

    // Derived columns, from the board's "to add" list.
    row.amrnet_id = amrnetId(organism, str(row[columns.accession]));
    row.year = year;
    row.month = month;
    row.day = day;
    row.collection = [str(row[columns.labContact]), year].filter(Boolean).join(' ') || null;
    row.unique_sample = duplicates.has(row) ? 'no' : 'yes';
    row.amrnet_dashboard_view = failures.length === 0 ? 'Include' : 'Exclude';
    row.amrnet_exclusions = failures;

    // Fields the dashboard reads.
    row[AMRNET_FIELDS.country] = rawCountry === '' ? '' : getCountryDisplayName(rawCountry);
    row[AMRNET_FIELDS.date] = year;
    if (columns.name) row[AMRNET_FIELDS.name] = str(row[columns.name]);

    if (organism === 'sentericaints') {
      row.LINEAGE = lineageForHc150(row.HC150);
    }
  }

  const included = rows.filter(row => row.amrnet_dashboard_view === 'Include');

  return {
    rows,
    report: {
      organism,
      source: ORGANISM_SOURCE[organism],
      total: rows.length,
      included: included.length,
      excluded: rows.length - included.length,
      // Grouped by rule, highest first — the shape the review screen renders.
      exclusions: validators
        .map(rule => ({ id: rule.id, label: rule.label, count: exclusionCounts.get(rule.id) }))
        .filter(entry => entry.count > 0)
        .sort((a, b) => b.count - a.count),
      byCountry: tally(included, row => row[AMRNET_FIELDS.country], 'country'),
      byYear: tally(included, row => row.year, 'year').sort((a, b) => a.year - b.year),
    },
  };
}

export { columnsFor } from './columns.js';
export { HC150_LINEAGES, lineageForHc150 } from './lineages.js';
export { parseCollectionDate, validatorsFor, VALIDATORS } from './rules.js';
