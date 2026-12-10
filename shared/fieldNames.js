/**
 * One name per concept, and the legacy spellings each collection still uses.
 *
 * The published collections were built over years, partly by hand, and the
 * same concept is spelled differently in each: the genome id is ``amrnet_id``
 * in the five Enterobase collections and ``Amrnet_id`` in the Pathogenwatch
 * ones, the name is ``Name`` in one group and ``NAME`` in the other, the
 * clustering column is ``LINcode`` for E. coli and ``lincode`` for
 * K. pneumoniae, and S. aureus has no id at all.
 *
 * Measured against the live collections on 2026-12-08; ``scripts/check-output-fields.js``
 * re-measures and fails when a collection drifts from what is written here.
 *
 * .. important::
 *
 *    ``CANONICAL`` is what the engine **writes**. ``LEGACY`` is what already
 *    exists and must still be **read**, because a collection keeps its old
 *    spelling until it is migrated. Readers go through ``readField``, so the
 *    dashboard works before, during and after a migration — rename the stored
 *    fields without that and every query that still names the old field
 *    returns nothing.
 *
 * Three concepts are already uniform across all ten collections and are
 * therefore left exactly as they are: ``GENOTYPE``, ``dashboard view`` and the
 * ``HC_d*`` clustering columns. Renaming a field that does not diverge buys
 * consistency on paper and costs a migration plus every reader of it —
 * ``GENOTYPE`` alone is read in 213 places.
 */

/** The name the engine writes for each concept. */
export const CANONICAL = {
  id: 'amrnet_id',
  version: 'amrnet_version',
  dbVersion: 'amrnetdb_version',
  dbDate: 'amrnetdb_date',
  name: 'NAME',
  accession: 'sample_accession',
  lincode: 'LINcode',
  // Already uniform everywhere. Listed so there is one place to look.
  genotype: 'GENOTYPE',
  country: 'COUNTRY_ONLY',
  date: 'DATE',
  dashboardView: 'dashboard view',
};

/**
 * The only two values the dashboard honours.
 *
 * Lower case, and that is not cosmetic: every API query is an equality match
 * on ``'include'`` (routes/api/optimized.js, aggregations.js, publicApi.js),
 * MongoDB equality is case-sensitive, and not one of the 1.5M published
 * documents spells it with a capital. A genome written as 'Include' sits in
 * the collection and is invisible on the dashboard.
 */
export const DASHBOARD_VIEW = { include: 'include', exclude: 'exclude' };

/**
 * Spellings that exist in the published data and are not canonical.
 *
 * Read-only: nothing writes these. An entry disappears from here when its
 * collection has been migrated and ``check-output-fields.js`` confirms it.
 *
 * @type {Record<string, Partial<Record<keyof typeof CANONICAL, string[]>>>}
 */
export const LEGACY = {
  styphi: {
    id: ['Amrnet_id'],
    version: ['Amrnet_version'],
    dbVersion: ['Amrnetdb_version'],
    dbDate: ['Amrnetdb_date'],
    accession: ['ACCESSION'],
  },
  kpneumo: {
    id: ['Amrnet_id'],
    version: ['Amrnet_version'],
    dbVersion: ['Amrnetdb_version'],
    dbDate: ['Amrnetdb_date'],
    accession: ['sample accession', 'Sample accession'],
    lincode: ['lincode'],
  },
  ngono: {
    id: ['Amrnet_id'],
    version: ['Amrnet_version'],
    dbVersion: ['Amrnetdb_version'],
    dbDate: ['Amrnetdb_date'],
    accession: ['ACCESSION'],
  },
  ecoli: { name: ['Name'], accession: ['sample_accession'] },
  decoli: { name: ['Name'], accession: ['sample_accession'] },
  shige: { name: ['Name'], accession: ['sample_accession'] },
  senterica: { name: ['Name'], accession: ['sample_accession'] },
  sentericaints: { name: ['Name'], accession: ['sample_accession'] },
  // No id, version or date column of any kind: S. aureus was loaded by
  // another route than the rest. It gets ids for the first time at migration.
  saureus: { accession: ['Sample accession'] },
  strepneumo: {
    id: ['Amrnet_id'],
    version: ['Amrnet_version'],
    dbVersion: ['Amrnetdb_version'],
    dbDate: ['Amrnetdb_date'],
    accession: ['Sample accession', 'Secondary sample accession'],
  },
};

/**
 * The id prefix each collection uses, standardised.
 *
 * The published values diverge — ``amrnet-st_1``, ``Amrnet-ng_1``,
 * ``amrnetdb-sh_1`` — and these are the spellings they become. Migration
 * rewrites the prefix; the number after the underscore is kept, so a genome
 * kept across a migration keeps its number.
 */
export const ID_PREFIX = {
  styphi: 'amrnet-st',
  kpneumo: 'amrnet-kp',
  ngono: 'amrnet-ng',
  ecoli: 'amrnet-ec',
  decoli: 'amrnet-dec',
  shige: 'amrnet-sh',
  senterica: 'amrnet-sen',
  sentericaints: 'amrnet-ints',
  // Dev-only collection; not published, so this prefix is not yet in any data.
  sentericaparatyphia: 'amrnet-spa',
  saureus: 'amrnet-sa',
  strepneumo: 'amrnet-sp',
};

/**
 * Build a genome id.
 *
 * @param {string} organism Collection key.
 * @param {number} sequence Number within the collection, 1-based.
 * @returns {string} e.g. 'amrnet-sh_2051'.
 */
export function buildId(organism, sequence) {
  const prefix = ID_PREFIX[organism];
  if (!prefix) throw new Error(`buildId: unknown organism '${organism}'`);
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`buildId: sequence must be a positive integer, got ${sequence}`);
  }
  return `${prefix}_${sequence}`;
}

/**
 * Every spelling of a concept in one collection, canonical first.
 *
 * @param {string} organism Collection key.
 * @param {keyof typeof CANONICAL} concept Concept name.
 * @returns {string[]} Field names to try, in order.
 */
export function aliasesFor(organism, concept) {
  const canonical = CANONICAL[concept];
  if (!canonical) throw new Error(`aliasesFor: unknown concept '${concept}'`);
  const legacy = LEGACY[organism]?.[concept] ?? [];
  return [canonical, ...legacy.filter(name => name !== canonical)];
}

/**
 * Read a concept off a document, whichever spelling it carries.
 *
 * @param {object} doc A stored document.
 * @param {string} organism Collection key.
 * @param {keyof typeof CANONICAL} concept Concept name.
 * @returns {unknown} The value, or undefined when no spelling is present.
 */
export function readField(doc, organism, concept) {
  for (const name of aliasesFor(organism, concept)) {
    const value = doc?.[name];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

/**
 * A MongoDB filter matching a concept's value under any spelling.
 *
 * Use when querying a collection that may not have been migrated yet.
 *
 * @param {string} organism Collection key.
 * @param {keyof typeof CANONICAL} concept Concept name.
 * @param {unknown} value Value to match.
 * @returns {object} A filter, `$or` when more than one spelling exists.
 */
export function filterFor(organism, concept, value) {
  const names = aliasesFor(organism, concept);
  if (names.length === 1) return { [names[0]]: value };
  return { $or: names.map(name => ({ [name]: value })) };
}
