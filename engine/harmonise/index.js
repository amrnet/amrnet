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
import { genomeRow } from '../download/analyses.js';
import { strainRow } from '../download/strains.js';
import { CANONICAL, DASHBOARD_VIEW } from '../../shared/fieldNames.js';
import { AMRNET_FIELDS, ORGANISM_SOURCE, columnsFor, purposeOfSampling } from './columns.js';
import {
  MIN_STUDY_GENOMES,
  genotype,
  latestCollectionYear,
  normaliseHcColumns,
  normaliseSerovar,
  parseCollectionDate,
  readColumn,
  validatorsFor,
} from './rules.js';
import { summarise } from './summarise.js';
import { getCountryDisplayName } from '../../shared/countryNames.js';

const str = value => (value == null ? '' : String(value).trim());

/**
 * Read a downloaded Pathogenwatch genome into a flat row, if that is what it
 * is.
 *
 * Stage 1 hands back what it downloaded and nothing else: a genome is a
 * details payload, a report and a project, because the artifact has to stay
 * raw so that a bug in reading it never costs another download. The columns
 * the rules want — `Country`, `Date`, `ST`, the Kleborate and PAARSNP
 * calls — are inside that report, so they are read here, where the work is
 * pure and can be re-run over an artifact already on disk.
 *
 * Enterobase arrives flat, but in its own vocabulary: straindata says
 * `sample_accession` and `collection_year` where the column map says
 * `Sample_accessions` and `Collection_date`, so a downloaded strain needs
 * translating too, by `strainRow`. The strain exports a curator uploads are
 * already in the map's vocabulary and pass straight through, as do the
 * Pathogenwatch CSV exports the pipeline used before the bulk endpoint
 * stopped working — which is why this looks at the row rather than only at
 * the organism.
 *
 * @param {object} row A raw downloaded row.
 * @param {string} organism AMRnet collection key.
 * @param {string} source The organism's upstream.
 * @returns {object} The row, flattened if it needed it.
 */
function readRow(row, organism, source) {
  if (source === 'pathogenwatch') {
    // A downloaded genome, as opposed to a row of an export: nested, and
    // carrying the uuid the identity now comes from.
    if (!row?.uuid || !row?.report) return { ...row };
    return genomeRow(organism, row);
  }

  if (source === 'enterobase') {
    // `_barcode` is the downloader's own stamp on a straindata record, and
    // `sts` is the list of typing schemes no export has.
    const downloaded = typeof row?._barcode === 'string' || Array.isArray(row?.sts);
    return downloaded ? strainRow(row) : { ...row };
  }

  return { ...row };
}

/**
 * A stable identifier for a genome.
 *
 * Derived rather than generated, so that a genome keeps the same id across
 * re-runs and across published versions — otherwise every update would look
 * like a complete replacement and rollback could not line versions up. 24 hex
 * characters, so it can be used directly as a MongoDB _id.
 *
 * What it is derived from is `columns.identity`: the Pathogenwatch uuid, and
 * the Enterobase strain barcode. It was the sample accession for both until
 * 9 December 2026, and an accession is exactly what neither upstream reliably
 * fills — never for the Pathogenwatch collections, and missing for 19% of
 * Enterobase strains. See columns.js for the counts either side.
 *
 * An identity this cannot read is still hashed, so any row missing one shares
 * an id with the others missing one. Both upstreams now name every genome, so
 * that is a path nothing takes; it is left in rather than made to throw,
 * because a curator's own upload may still arrive without one and refusing to
 * harmonise it would hide the row instead of showing why it was excluded.
 *
 * @param {string} organism AMRnet collection key.
 * @param {string} identity The genome's identity, per `columns.identity`.
 * @returns {string} 24-character hex id.
 */
export function amrnetId(organism, identity) {
  return createHash('sha1').update(`${organism}:${identity}`).digest('hex').slice(0, 24);
}

/**
 * The studies that contribute too few genomes to be usable.
 *
 * Counted over the whole download, because a study's size is a property of the
 * dataset and not of a row. Only the collections whose column map names a
 * study have one; for the rest this is an empty set and the rule stands down.
 *
 * @param {object[]} rows Rows read from the download.
 * @param {object} columns Column map in force.
 * @returns {Set<string>} Study accessions below the threshold.
 */
function findSmallStudies(rows, columns) {
  const small = new Set();
  if (!columns.study) return small;
  const counts = new Map();
  for (const row of rows) {
    const study = str(readColumn(row, columns.study));
    if (study === '') continue;
    counts.set(study, (counts.get(study) ?? 0) + 1);
  }
  for (const [study, count] of counts) {
    if (count < MIN_STUDY_GENOMES) small.add(study);
  }
  return small;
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
 * they carry `'dashboard view': 'exclude'` and an `amrnet_exclusions` array
 * naming the rules they failed, so the curator can see and download them.
 *
 * The field is the one the dashboard reads, spelled the way it reads it. Until
 * 9 December 2026 this wrote `amrnet_dashboard_view: 'Include'` — a different
 * field, and a capital not one of the 1.5 million published documents uses.
 * Every API query matches `'dashboard view'`, and three of them match
 * `'include'` exactly, so a row the engine had just passed was invisible on
 * the dashboard: harmonisation said include and the dashboard never saw it
 * said anything. The name and the values come from shared/fieldNames.js now,
 * which is where they are defined and measured.
 *
 * @param {object[]} rawRows Parsed upstream rows. Not modified.
 * @param {object} options Options.
 * @param {string} options.organism AMRnet collection key.
 * @param {object} [options.columns] Column overrides, see columns.js.
 * @param {number} [options.maxYear] Latest plausible collection year.
 * @returns {{rows: object[], report: object}} Cleaned rows and the dry-run report.
 */
/**
 * Names the published collections use, where they differ from the ones the
 * download stage writes.
 *
 * engine/download/analyses.js deliberately writes Pathogenwatch's own CSV
 * header, because that is what the published collections were built from, and
 * says the handful that differ are renamed here. This one never was.
 *
 * Kleborate's own module returns the count as `num_resistance_classes`; only
 * the CSV download calls it `resistance_class_count`. The K. pneumoniae
 * dashboard reads Kleborate's name in five places — Pansusceptible, the
 * pansusceptible share by year and by genotype, the mean number of resistance
 * classes, and the convergence plot's resistance axis — so without this the
 * column is absent and all five read a genome as having no resistance at all.
 *
 * The count itself is not renamed to match the published values, because those
 * cannot be matched: for the same `Bla_chr` and `Omp_mutations` state the
 * published collection is variously one higher, two higher, equal and one
 * lower than Kleborate's rule, which is why resistanceCounts follows Kleborate
 * instead. See the note on `Bla_chr` in engine/download/analyses.js.
 */
const PUBLISHED_NAMES = { resistance_class_count: 'num_resistance_classes' };

export function harmonise(rawRows, { organism, columns: overrides, maxYear } = {}) {
  if (!organism) {
    throw new Error('harmonise: an organism is required');
  }
  const columns = columnsFor(organism, overrides);
  const validators = validatorsFor(organism);
  // The bound itself lives in rules.js. It was duplicated here with a `+ 1`,
  // which is the copy the whole pipeline actually used — so changing the
  // default on `parseCollectionDate` alone changed nothing, and a reload still
  // accepted next year's dates.
  const latestYear = maxYear ?? latestCollectionYear();
  // One value for the whole collection, so it is read once rather than per row.
  const purpose = purposeOfSampling(organism);

  // Copy before touching anything: the caller's artifact stays as downloaded.
  const source = ORGANISM_SOURCE[organism];
  const rows = rawRows.map(row => readRow(row, organism, source));
  const duplicates = findDuplicates(rows, columns);
  const smallStudies = findSmallStudies(rows, columns);
  // `organism` is on the context because one rule has to know which column
  // the dashboard actually groups by: see 'mlst-blank' and 'genotype-blank'.
  const context = { columns, duplicates, smallStudies, maxYear: latestYear, organism };

  for (const row of rows) {
    normaliseHcColumns(row);
    // Before the rules run, so an exclusion reason quotes the serovar as the
    // dashboard will show it rather than as Enterobase wrote it.
    normaliseSerovar(row, columns);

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
    row[CANONICAL.dashboardView] = failures.length === 0 ? DASHBOARD_VIEW.include : DASHBOARD_VIEW.exclude;
    row.amrnet_exclusions = failures;

    // Fields the dashboard reads.
    for (const [written, published] of Object.entries(PUBLISHED_NAMES)) {
      if (written in row) {
        row[published] = row[written];
        delete row[written];
      }
    }
    row[AMRNET_FIELDS.country] = rawCountry === '' ? '' : getCountryDisplayName(rawCountry);
    row[AMRNET_FIELDS.date] = year;
    // Null only for the curated collections, whose curation owns this field.
    if (purpose !== null) row[AMRNET_FIELDS.purpose] = purpose;
    row[AMRNET_FIELDS.genotype] = genotype(organism, row, columns);
    if (columns.name) row[AMRNET_FIELDS.name] = str(readColumn(row, columns.name));
  }

  return {
    rows,
    report: {
      organism,
      source,
      ...summarise(rows, validators),
    },
  };
}

export { columnsFor } from './columns.js';
export { INTS_LINEAGES, intsLineage } from './lineages.js';
export { latestCollectionYear, parseCollectionDate, validatorsFor, VALIDATORS } from './rules.js';
