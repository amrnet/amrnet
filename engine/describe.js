/**
 * What the engine does to one organism, in words, derived from the engine.
 *
 * The curation page needs to tell a curator two things about their dataset:
 * what harmonisation does to a genome when it arrives, and how that genome is
 * then sorted into an AMRnet collection. Both are decided by code in
 * engine/harmonise and engine/catalogue.
 *
 * So this reads that code rather than restating it. The column maps, the
 * validator list and the collection rules are the same objects the pipeline
 * runs on, which means the page cannot drift from what actually happens: add
 * a validator and it appears, change which database feeds a collection and
 * the relationship on the page changes with it.
 *
 * The one thing that cannot be derived is a plain-English sentence for a
 * membership predicate. Those live beside the predicates themselves, as
 * `describes` and `lineageDescription`, so the sentence and the rule are
 * edited together or not at all.
 */

import { ENTEROBASE_COLLECTIONS } from './catalogue/collections.js';
import { ENTEROBASE_DATABASES, ORGANISM_SOURCE, columnsFor } from './harmonise/columns.js';
import { validatorsFor } from './harmonise/rules.js';

/**
 * Columns harmonisation adds to every genome, whatever the organism.
 *
 * Kept beside engine/harmonise/index.js, which writes them.
 */
const DERIVED_COLUMNS = [
  { name: 'amrnet_id', description: 'Stable id, from the organism and the accession.' },
  { name: 'year, month, day', description: 'Parsed from the collection date.' },
  { name: 'COUNTRY_ONLY', description: 'Country name mapped to AMRnet’s spelling.' },
  { name: 'DATE', description: 'Collection year, as the dashboard reads it.' },
  { name: 'collection', description: 'Lab contact and year, for grouping.' },
  { name: 'unique_sample', description: "'no' when another genome shares the accession." },
  { name: 'amrnet_dashboard_view', description: "'Include' or 'Exclude' — what the dashboard honours." },
  { name: 'amrnet_exclusions', description: 'Why a genome was excluded, rule by rule.' },
];

/**
 * The upstream columns harmonisation reads for an organism.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {Array<{role: string, column: string}>} Role and upstream column name.
 */
function columnsRead(organism) {
  const columns = columnsFor(organism);
  return Object.entries(columns)
    .filter(([, column]) => typeof column === 'string' && column !== '')
    .map(([role, column]) => ({ role, column }));
}

/**
 * How an organism relates to the other collections from the same download.
 *
 * A Pathogenwatch download is already one collection, so there is nothing to
 * say. An Enterobase download is a whole database that the catalogue stage
 * splits, which is where the subset relationships come from: decoli and shige
 * are carved out of the same E. coli download as ecoli, and sentericaints out
 * of the same S. enterica download as senterica.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {object|null} The relationship, or null when there is no split.
 */
function relationship(organism) {
  const entry = ENTEROBASE_COLLECTIONS[organism];
  if (!entry) return null;

  const siblings = (ENTEROBASE_DATABASES[entry.database] ?? []).filter(key => key !== organism);
  return {
    database: entry.database,
    // The database is downloaded and harmonised once; these collections are
    // all cut from that one download.
    siblings,
    describes: entry.describes ?? null,
    lineageDescription: entry.lineageDescription ?? null,
    // Deliberately stated: the collections overlap, so the parts do not sum to
    // the whole and a curator comparing totals should not expect them to.
    overlaps: organism === 'decoli' || organism === 'shige' ? ['decoli', 'shige'] : [],
  };
}

/**
 * Describe the pipeline for one organism.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {object} What is harmonised, and what is classified afterwards.
 */
export function describePipeline(organism) {
  const source = ORGANISM_SOURCE[organism];
  if (!source) {
    throw new Error(`describePipeline: unknown organism '${organism}'`);
  }

  return {
    organism,
    source,
    harmonise: {
      columnsRead: columnsRead(organism),
      derived: DERIVED_COLUMNS,
      // An excluded genome is kept, flagged rather than dropped, so the
      // exclusion can be reviewed and reversed.
      exclusions: validatorsFor(organism).map(rule => ({ id: rule.id, label: rule.label })),
    },
    classify: relationship(organism),
  };
}

/**
 * Describe every organism the engine handles.
 *
 * @returns {object[]} One description per organism.
 */
export function describeAll() {
  return Object.keys(ORGANISM_SOURCE).map(describePipeline);
}
