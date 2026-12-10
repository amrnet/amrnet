/**
 * Harmonisation rules.
 *
 * Two kinds, run in this order:
 *
 *   normalisers  change a row in place (rename columns, split dates, map
 *                country names). They never reject anything.
 *   validators   decide whether a row may appear on the dashboard. They never
 *                change it. Each returns null to pass, or a reason to exclude.
 *
 * Rejected rows are kept, not deleted — they are marked
 * ``'dashboard view': 'exclude'`` so a curator can see what was dropped
 * and why, which is the whole point of the review screen. The rule ids below
 * are what the exclusions are grouped by there, so they are part of the
 * interface: renaming one changes what a curator sees.
 *
 * Source: the "Data ingestion - Enterobase" Miro board, repeated for
 * Pathogenwatch on "Data_flow_AMRnet".
 */

import countries from '../../shared/countries.js';
import { getCountryDisplayName } from '../../shared/countryNames.js';
import { GENOTYPE_RULES, ST_PREFIX } from './columns.js';
import { intsLineage } from './lineages.js';

const CANONICAL_COUNTRIES = new Set(countries);

/**
 * Read a mapped column off a row.
 *
 * A column map entry may name one column or several. Pathogenwatch records a
 * country in `Country` or in `Country Code` and never in both, so a single
 * name would lose two rows in five; where a list is given the first non-empty
 * one wins, in the order written.
 *
 * @param {object} row Upstream row.
 * @param {string|string[]|null} spec Column name, names, or nothing.
 * @returns {*} The value, or undefined.
 */
export function readColumn(row, spec) {
  if (spec == null) return undefined;
  if (!Array.isArray(spec)) return row[spec];
  for (const name of spec) {
    const value = row[name];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
}

/**
 * Enterobase's marker for a serovar it inferred rather than read off the
 * submission. Written both ways in the data — 'Paratyphi A (predicted)' and
 * 'Paratyphi A (Predicted)' — so the match ignores case.
 *
 * Not anchored to the end, because three rows carry a second note after it:
 * 'Kentucky (Predicted) (NCBI prediction Infantis)', where SISTR and NCBI
 * disagree, and '47:k:- (predicted) (Monophasic Dahomey)'. An end-anchored
 * match left the marker in those, which is the one thing this is meant to
 * remove. Matching anywhere is still safe for an antigenic formula's own
 * parentheses: '(1)' is not the word 'predicted'.
 */
const PREDICTED_MARKER = /\s*\(predicted\)/gi;

/**
 * Drop Enterobase's '(predicted)' marker from a serovar.
 *
 * The marker says how the call was reached, not what it is, and it split the
 * dashboard filter into near-duplicates: S. enterica carried 85,107
 * 'Enteritidis' beside 29,465 'Enteritidis (predicted)', and 49,192
 * 'Typhimurium' beside 9,005 'Typhimurium (predicted)' — 113,991 rows in all,
 * a fifth of the collection, listed apart from the serovar they belong to.
 * Paratyphi A was split three ways, by the marker and then by its own
 * capitalisation.
 *
 * Nothing downstream reads the marker. serovarIs() in the catalogue already
 * matches a bare name or a name followed by anything, which is how the Typhi
 * and Paratyphi exclusions kept working either way, and sentericaints takes
 * its serovar from the lineage rather than from this column at all.
 *
 * What is lost is the provenance: after this the published row no longer says
 * whether Enterobase read the serovar or inferred it. That is recoverable from
 * Enterobase, and the split filter was the thing curators had to look at.
 *
 * @param {object} row Harmonised row, modified in place.
 * @param {object} columns Column map for the organism.
 * @returns {void}
 */
export function normaliseSerovar(row, columns) {
  const spec = columns?.serovar;
  if (spec == null) return;

  // readColumn accepts a name or a list of fallbacks; write back to whichever
  // key actually held the value, so a fallback column is not left behind.
  const names = Array.isArray(spec) ? spec : [spec];
  for (const name of names) {
    const raw = row[name];
    if (typeof raw !== 'string') continue;
    // Collapse the gap the marker leaves behind, so 'X (predicted) (note)'
    // comes out as 'X (note)' rather than with a double space.
    const tidy = raw
      .replace(PREDICTED_MARKER, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (tidy !== raw) row[name] = tidy;
  }
}

/**
 * Country values that are not countries. Listed explicitly on the board, so
 * they get their own exclusion reason rather than being lumped in with
 * ordinary unrecognised spellings — a curator seeing 'South america' wants to
 * know the upstream record is a region, not a typo.
 */
const NON_COUNTRY_VALUES = new Set(
  [
    'unknow',
    'unknown',
    'unresolved',
    'south america',
    'antiles',
    'south-east asia',
    'southeast asia',
    'western asia',
    'north africa',
    'west africa',
    'yugoslavia',
    'jugoslavia',
    'poland/hungary',
    'india/nepal',
    'india/burma',
    'korea',
    'middle east',
  ].map(v => v.toLowerCase()),
);

/**
 * Pathovar values that are not a diarrhoeagenic E. coli call at all.
 *
 * `E. albertii` is a different species. `Clade V` and `CladeV` are cryptic
 * Escherichia clades, not E. coli. `E. coli - ERROR` is a typing run that
 * failed. None of them belongs on an E. coli dashboard, and the curators
 * asked for all four to be excluded.
 */
const NOT_A_PATHOVAR = new Set(['e. albertii', 'clade v', 'cladev', 'e. coli - error']);

/** SISTR1 serovar values that carry no serovar. */
const INVALID_SEROVARS = new Set(['-ve', 'na', 'nd', '-:-:-', '']);

/**
 * A serovar that carries a second, conflicting call rather than a note.
 *
 * One row of 522,200: 'Kentucky (Predicted) (NCBI prediction Infantis)', where
 * SISTR read Kentucky and NCBI read Infantis. Louise's decision is to exclude
 * it — a contested serovar is the one field the senterica collection leans on,
 * and the dashboard cannot show two answers.
 *
 * Narrow on purpose. A second parenthesis is not itself a disagreement:
 * '47:k:- (predicted) (Monophasic Dahomey)', the only other such value, names
 * the same serovar twice over — Dahomey with no phase 2 — and stays.
 *
 * Unlike serovar-invalid this does not spare a genome that has an invasive
 * lineage. No such genome exists today, and inventing an untested escape for
 * one would be guessing at which answer to believe; excluding is what was
 * asked. Reverse it by returning null when intsLineage(row) !== null.
 */
const SEROVAR_DISAGREEMENT = /\(\s*NCBI\s+prediction\s/i;

/** Subspecies IIIb patterns the board lists as unusable, e.g. 'IIIb 8:r:z'. */
const IIIB_SEROVAR = /^IIIb\s/i;

/** Earliest collection year treated as plausible. */
export const EARLIEST_YEAR = 1900;

const str = value => (value == null ? '' : String(value).trim());

/* ------------------------------------------------------------------ *
 * Normalisers
 * ------------------------------------------------------------------ */

/**
 * Rename hierarchical clustering columns: the Enterobase 'd' prefix becomes
 * 'HC'. d0, d2, d5 ... d2850 -> HC0, HC2, HC5 ... HC2850.
 *
 * @param {object} row Row to rewrite.
 * @returns {object} The same row.
 */
export function normaliseHcColumns(row) {
  for (const key of Object.keys(row)) {
    const match = /^d(\d+)$/.exec(key);
    if (match) {
      row[`HC${match[1]}`] = row[key];
      delete row[key];
    }
  }
  return row;
}

/**
 * Parse a collection date into year, month and day.
 *
 * Accepts YYYY, YYYY-MM and YYYY-MM-DD. Anything else — including the values
 * the board lists as seen in the wild (-2205, 0, 1, 235, 1200, 1545, 201906) —
 * yields a null year, which the date validator then rejects.
 *
 * @param {string} value Raw collection date.
 * @param {number} [maxYear] Latest plausible year; defaults to next year.
 * @returns {{year: number|null, month: number|null, day: number|null}} Parts.
 */
export function parseCollectionDate(value, maxYear = new Date().getUTCFullYear() + 1) {
  const text = str(value);
  const empty = { year: null, month: null, day: null };
  if (!text) return empty;

  // Either separator. Pathogenwatch writes both: 1,020 of the 1,097 kpneumo
  // genomes the rule rejected for an unreadable date were slash-separated
  // ('2015/6/9', '2015/06/12'), and the only thing wrong with them was the
  // slash. A range such as '2015/2016' still fails, because a four-digit
  // second part does not match \d{1,2} — an uncertain year stays uncertain
  // rather than quietly becoming 2015.
  const match = /^(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?$/.exec(text);
  if (!match) return empty;

  const year = Number(match[1]);
  if (year < EARLIEST_YEAR || year > maxYear) return empty;

  const month = match[2] === undefined ? null : Number(match[2]);
  const day = match[3] === undefined ? null : Number(match[3]);
  if (month !== null && (month < 1 || month > 12)) return { year, month: null, day: null };
  if (day !== null && (day < 1 || day > 31)) return { year, month, day: null };

  return { year, month, day };
}

/* ------------------------------------------------------------------ *
 * Validators
 * ------------------------------------------------------------------ */

/**
 * Every validator: (row, context) => null | string.
 *
 * `id` groups the exclusions on the review screen. `label` is what a curator
 * reads there. `appliesTo` is 'all' or a list of organism keys.
 */
/**
 * The genotype the dashboard groups a collection by.
 *
 * Which figure that is differs per collection — the seven-locus ST for eight
 * of the nine, Genotyphi's own scheme for S. Typhi — but an ST is written one
 * way everywhere. See `GENOTYPE_RULES` in columns.js for each collection and
 * for what standardising the prefix relabels.
 *
 * A collection with no rule gets no genotype rather than a guessed one. So
 * does a genome with nothing to name — `'ST'` on its own, which is what the
 * published senterica, ecoli and shige collections hold for a blank MLST, is
 * a prefix pretending to be an answer.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} row A row, already read into columns.
 * @param {object} columns The collection's column map.
 * @returns {string} The genotype, or '' where there is none.
 */
export function genotype(organism, row, columns) {
  const rule = GENOTYPE_RULES[organism];
  if (!rule) return '';
  const raw = str(readColumn(row, rule.mlst ? columns.mlst : rule.column));
  // '-ve' is Enterobase's way of saying it tried and found nothing, and the
  // mlst-blank validator already excludes both.
  if (raw === '' || raw === '-ve') return '';
  return rule.mlst ? `${ST_PREFIX}${raw}` : raw;
}

export const VALIDATORS = [
  {
    id: 'country-blank',
    label: 'Country blank',
    appliesTo: 'all',
    evaluate(row, { columns }) {
      return str(readColumn(row, columns.country)) === '' ? 'no country recorded' : null;
    },
  },
  {
    id: 'country-not-a-country',
    label: 'Country is a region or a former state',
    appliesTo: 'all',
    evaluate(row, { columns }) {
      const raw = str(readColumn(row, columns.country));
      if (raw === '') return null; // country-blank owns this case
      return NON_COUNTRY_VALUES.has(raw.toLowerCase()) ? `'${raw}' is not a country` : null;
    },
  },
  {
    id: 'country-unrecognised',
    label: 'Country not in the map',
    appliesTo: 'all',
    evaluate(row, { columns }) {
      const raw = str(readColumn(row, columns.country));
      if (raw === '' || NON_COUNTRY_VALUES.has(raw.toLowerCase())) return null;
      const mapped = getCountryDisplayName(raw);
      return CANONICAL_COUNTRIES.has(mapped) ? null : `'${raw}' has no match in the map's country list`;
    },
  },
  {
    id: 'date-invalid',
    label: 'Collection date blank or invalid',
    appliesTo: 'all',
    evaluate(row, { columns, maxYear }) {
      const raw = str(readColumn(row, columns.collectionDate));
      if (raw === '') return 'no collection date recorded';
      const { year } = parseCollectionDate(raw, maxYear);
      return year === null ? `'${raw}' is not a usable date` : null;
    },
  },
  {
    id: 'mlst-blank',
    label: 'MLST blank',
    appliesTo: 'all',
    evaluate(row, { columns, organism }) {
      // Only where an ST is the thing the dashboard groups by. S. Typhi groups
      // by the Genotyphi genotype instead, and gating it on an ST would be
      // gating it on a column the dashboard never reads — the Typhi download
      // writes its sequence type as 'MLST ST (EnteroBase)', so 'ST' reads blank
      // for all 14,100 genomes and this rule, left as it was, would have
      // excluded the entire collection the first time anybody reloaded it.
      // 'genotype-blank' covers Typhi instead.
      if (GENOTYPE_RULES[organism] && !GENOTYPE_RULES[organism].mlst) return null;
      if (!columns.mlst) return null;
      const raw = str(readColumn(row, columns.mlst));
      return raw === '' || raw === '-ve' ? 'no MLST assigned' : null;
    },
  },
  {
    id: 'genotype-blank',
    label: 'Genotype blank',
    appliesTo: ['styphi'],
    // The counterpart of 'mlst-blank' for the one collection whose lineage is
    // not an ST. S. Typhi is grouped by its Genotyphi genotype ('H58', '4.3.1'
    // and so on), so that is the column a genome has to carry to be placed.
    //
    // Untested against a real download: styphi is curated and has not been
    // reloaded, so the column name here comes from GENOTYPE_RULES rather than
    // from a file anybody has read. Whoever reloads Typhi should confirm it
    // against the download before trusting the count.
    evaluate(row, { organism }) {
      const rule = GENOTYPE_RULES[organism];
      if (!rule || rule.mlst) return null;
      const raw = str(readColumn(row, rule.column));
      return raw === '' || raw === '-ve' ? `no ${rule.column} assigned` : null;
    },
  },
  {
    id: 'pathovar-not-ecoli',
    label: 'Pathovar is not a diarrhoeagenic E. coli',
    appliesTo: ['ecoli'],
    evaluate(row, { columns }) {
      if (!columns.pathovar) return null;
      const raw = str(readColumn(row, columns.pathovar));
      return NOT_A_PATHOVAR.has(raw.toLowerCase()) ? `pathovar '${raw}' is not a diarrhoeagenic E. coli` : null;
    },
  },
  {
    id: 'serovar-invalid',
    label: 'SISTR1 serovar invalid',
    appliesTo: ['senterica', 'sentericaints'],
    evaluate(row, { columns }) {
      if (!columns.serovar) return null;
      const raw = str(readColumn(row, columns.serovar));

      // A genome whose HC150 names one of the seven invasive lineages is
      // already identified by that lineage: iTYM ST19-L4 *is* an invasive
      // Typhimurium, whether or not SISTR managed a call. The serovar is
      // what the senterica collection leans on — it is the only thing
      // separating a genome from Typhi and Paratyphi — but it settles
      // nothing the lineage has not already settled, so a missing call is
      // not a reason to hide these.
      //
      // This recovers 16,203 iNTS genomes the rule was dropping, the
      // single largest reason the collection came out smaller than the
      // database it replaces.
      if (intsLineage(row) !== null) return null;

      if (INVALID_SEROVARS.has(raw.toLowerCase())) return `serovar '${raw || '(blank)'}' carries no serovar`;
      return IIIB_SEROVAR.test(raw) ? `serovar '${raw}' is an unusable subspecies IIIb call` : null;
    },
  },
  {
    id: 'serovar-disagreement',
    label: 'Serovar callers disagree',
    appliesTo: ['senterica', 'sentericaints'],
    evaluate(row, { columns }) {
      if (!columns.serovar) return null;
      const raw = str(readColumn(row, columns.serovar));
      if (!SEROVAR_DISAGREEMENT.test(raw)) return null;
      return `serovar '${raw}' records a second, conflicting call`;
    },
  },
  {
    id: 'duplicate-accession',
    label: 'Duplicate sample accession',
    appliesTo: 'all',
    // Needs the whole dataset, so the transform resolves it up front and
    // leaves the answer on the context.
    evaluate(row, { duplicates, columns }) {
      const accession = str(readColumn(row, columns.accession));
      return duplicates.has(row) ? `sample accession '${accession}' appears more than once` : null;
    },
  },
];

/**
 * Validators that apply to an organism, in declaration order.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {object[]} Applicable validators.
 */
export function validatorsFor(organism) {
  return VALIDATORS.filter(rule => rule.appliesTo === 'all' || rule.appliesTo.includes(organism));
}
