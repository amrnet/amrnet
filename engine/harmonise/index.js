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
import { normaliseHcColumns, parseCollectionDate, readColumn, validatorsFor } from './rules.js';
import { summarise } from './summarise.js';
import { getCountryDisplayName } from '../../shared/countryNames.js';

const str = value => (value == null ? '' : String(value).trim());

/**
 * A stable identifier for a genome.
 *
 * Derived rather than generated, so that a genome keeps the same id across
 * re-runs and across published versions — otherwise every update would look
 * like a complete replacement and rollback could not line versions up. 24 hex
 * characters, so it can be used directly as a MongoDB _id.
 *
 * What it is derived from is `columns.identity`, which is the sample accession
 * for Enterobase and the Pathogenwatch uuid for Pathogenwatch. It was the
 * sample accession for both until 9 December 2026, which for Pathogenwatch
 * meant a column the API never fills: see columns.js for the counts, and for
 * why no accession column can serve.
 *
 * An identity this cannot read is still hashed, and so every row missing one
 * shares an id. That is left alone here rather than quietly changed, because
 * which rows those are, and whether they should be published at all, is a
 * curator's call and there is no rule that excludes them yet.
 *
 * @param {string} organism AMRnet collection key.
 * @param {string} identity The genome's identity, per `columns.identity`.
 * @returns {string} 24-character hex id.
 */
export function amrnetId(organism, identity) {
  return createHash('sha1').update(`${organism}:${identity}`).digest('hex').slice(0, 24);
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
    const accession = str(readColumn(row, columns.accession));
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

  for (const row of rows) {
    normaliseHcColumns(row);

    const rawCountry = str(readColumn(row, columns.country));
    const { year, month, day } = parseCollectionDate(readColumn(row, columns.collectionDate), latestYear);

    const failures = [];
    for (const rule of validators) {
      const reason = rule.evaluate(row, context);
      if (reason) {
        failures.push({ id: rule.id, label: rule.label, reason });
      }
    }

    // Derived columns, from the board's "to add" list.
    row.amrnet_id = amrnetId(organism, str(readColumn(row, columns.identity)));
    row.year = year;
    row.month = month;
    row.day = day;
    row.collection = [str(readColumn(row, columns.labContact)), year].filter(Boolean).join(' ') || null;
    row.unique_sample = duplicates.has(row) ? 'no' : 'yes';
    row.amrnet_dashboard_view = failures.length === 0 ? 'Include' : 'Exclude';
    row.amrnet_exclusions = failures;

    // Fields the dashboard reads.
    row[AMRNET_FIELDS.country] = rawCountry === '' ? '' : getCountryDisplayName(rawCountry);
    row[AMRNET_FIELDS.date] = year;
    if (columns.name) row[AMRNET_FIELDS.name] = str(readColumn(row, columns.name));
  }

  return {
    rows,
    report: {
      organism,
      source: ORGANISM_SOURCE[organism],
      ...summarise(rows, validators),
    },
  };
}

export { columnsFor } from './columns.js';
export { INTS_LINEAGES, intsLineage } from './lineages.js';
export { parseCollectionDate, validatorsFor, VALIDATORS } from './rules.js';
