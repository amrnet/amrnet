/**
 * What belongs in each AMRnet collection, and how its lineages are named.
 *
 * The definitions here come from the published organism pages — docs/ecoli.rst,
 * docs/decoli.rst, docs/shige.rst, docs/senterica.rst, docs/sentericaints.rst —
 * not from the Miro board. Where the two disagree the docs win: they are what
 * AMRnet tells the public its dashboards contain, and they are more precise.
 *
 * Two places the board reads differently, worth knowing about:
 *
 *   * The board puts "filter by HC400" between Shigella and the shige
 *     collection, and "filter by HC150" between the Salmonella serovars and
 *     the INTS collection. For shige the docs win: HC400 names a lineage and
 *     does not decide membership. For INTS the board was right, and the
 *     curators have confirmed it — see `sentericaints` below, where the two
 *     doc paragraphs contradict each other and the narrower one is correct.
 *   * The board describes the collections as a series of filters, which reads
 *     like a partition. It is not one: EIEC genomes belong to both `decoli`
 *     (which lists EIEC among its pathotypes) and `shige` (which is
 *     "Shigella + EIEC"). A genome may legitimately land in two collections.
 *
 * .. warning::
 *
 *    The *values* matched below — how Enterobase spells a pathotype, a
 *    species, a Shigella call — were not available to check against a real
 *    export. Matching is therefore deliberately loose (case-insensitive,
 *    substring on the abbreviation) and must be confirmed against a real
 *    download. The counts a curator sees depend on it.
 */

import { CANONICAL } from '../../shared/fieldNames.js';
import { intsLineage } from '../harmonise/lineages.js';
import { isEiecLincode } from '../harmonise/lincode.js';

const str = value => (value == null ? '' : String(value).trim());
const upper = value => str(value).toUpperCase();

/** Pathotypes shown on the diarrhoeagenic E. coli dashboard (docs/decoli.rst). */
export const DECOLI_PATHOTYPES = ['STEC', 'EHEC', 'ETEC', 'EPEC', 'EIEC'];

/**
 * The serovar the Paratyphi A collection is cut on.
 *
 * Named once because two collections depend on it meaning the same thing:
 * `senterica` excludes it, `sentericaparatyphia` is exactly what it excludes.
 */
export const PARATYPHI_A_SEROVAR = 'paratyphi a';

/** Serotypes excluded from the non-typhoidal collection (docs/senterica.rst). */
export const TYPHOIDAL_SEROVARS = ['typhi', PARATYPHI_A_SEROVAR, 'paratyphi b', 'paratyphi c'];

/** Serotypes that make up the invasive collection (docs/sentericaints.rst). */
export const INTS_SEROVARS = ['typhimurium', 'enteritidis'];

/** S. enterica subsp. enterica, by hierarchical clustering (docs/senterica.rst). */
export const SUBSP_ENTERICA_HC2850 = 2;

/**
 * Read a pathotype abbreviation off a row.
 *
 * Enterobase may give 'STEC', 'Shiga toxin-producing E. coli', or a combined
 * call. Return every abbreviation mentioned.
 *
 * @param {object} row Harmonised row.
 * @param {object} columns Column map.
 * @returns {string[]} Abbreviations found, e.g. ['EIEC'].
 */
/**
 * Whether a genome is EIEC.
 *
 * Two independent readings, because each covers what the other misses. The
 * Pathovar is Enterobase's own call but reaches us only through an exported
 * file. The LIN code arrives with every download, and the curated table maps
 * its prefixes to EIEC — the mapping Enterobase proposed when asked how to
 * identify these lineages without the Pathovar.
 *
 * Measured over the December 2026 download, the LIN code alone places 8,440
 * EIEC genomes that species and an absent Pathovar would both have missed.
 *
 * @param {object} row Harmonised row.
 * @param {object} columns Column map.
 * @returns {boolean} Whether it is EIEC.
 */
export function isEiec(row, columns) {
  const pathovar = upper(row[columns.pathovar]);
  // Enterobase's own call settles it, either way. A genome it typed EHEC is
  // not EIEC however its LIN code falls, so the LIN code is read only where
  // there is no Pathovar to read instead. 'ND' is Enterobase saying it did
  // not determine one, which is silence rather than a call.
  if (pathovar !== '' && pathovar !== NOT_DETERMINED) return pathovar.includes('EIEC');
  return isEiecLincode(str(row[LINCODE_FIELD]));
}

export function pathotypesOf(row, columns) {
  const raw = upper(row[columns.pathovar]);
  // EIEC can be read off the LIN code when no Pathovar came with the
  // download; the other four pathotypes have no such second source.
  if (raw === '' || raw === NOT_DETERMINED) {
    return isEiecLincode(str(row[LINCODE_FIELD])) ? ['EIEC'] : [];
  }
  return DECOLI_PATHOTYPES.filter(code => raw.includes(code));
}

/**
 * Whether Enterobase classified this genome as Shigella.
 *
 * @param {object} row Harmonised row.
 * @param {object} columns Column map.
 * @returns {boolean} True for any Shigella species.
 */
export function isShigella(row, columns) {
  const species = str(row[columns.species]).toLowerCase();
  const pathovar = str(row[columns.pathovar]).toLowerCase();
  return species.includes('shigella') || pathovar.includes('shigella');
}

/**
 * The Shigella species name, for lineage labelling.
 *
 * @param {object} row Harmonised row.
 * @param {object} columns Column map.
 * @returns {string|null} e.g. 'S. sonnei', or null when not determinable.
 */
export function shigellaSpecies(row, columns) {
  const text = `${str(row[columns.species])} ${str(row[columns.pathovar])}`.toLowerCase();
  for (const species of ['sonnei', 'flexneri', 'boydii', 'dysenteriae']) {
    if (text.includes(species)) return `S. ${species}`;
  }
  return null;
}

/**
 * Whether a genome belongs to the Shigella + EIEC collection.
 *
 * Enterobase's Pathovar decides first. A genome it typed as a diarrhoeagenic
 * E. coli is here only when that type is EIEC and nothing else: an EHEC or an
 * ETEC is not Shigella, and a combination call like 'EIEC/EPEC' is too
 * uncertain to label a lineage with.
 *
 * Otherwise the genome is here for being Shigella, and only a named species
 * counts. A bare 'Shigella', or an E. albertii, has no species to build
 * 'S. flexneri 237' out of, which is why 35,541 genomes were published into
 * this collection with no lineage at all.
 *
 * @param {object} row Harmonised row.
 * @param {object} columns Column map.
 * @returns {boolean} Whether it belongs.
 */
export function shigeMember(row, columns) {
  const pathotypes = pathotypesOf(row, columns);
  if (pathotypes.length > 0) return pathotypes.length === 1 && pathotypes[0] === EIEC;

  // A Pathovar that names no species is not a Shigella call, and E. albertii
  // is a different organism. Both occur on genomes whose species field does
  // name a Shigella, so the species alone would let them in.
  const pathovar = str(row[columns.pathovar]).trim().toLowerCase();
  if (pathovar === 'shigella' || pathovar.startsWith('e. albertii')) return false;

  return shigellaSpecies(row, columns) !== null;
}

/**
 * The serovar of an invasive lineage, read off the lineage itself.
 *
 * This collection holds two serovars and no others: the lineage names say so,
 * iTYM for invasive Typhimurium and iENT for invasive Enteritidis. The filter
 * should therefore offer exactly those two.
 *
 * SISTR's own call cannot do that job here. Across the collection it reads
 * 'Typhimurium', 'Typhimurium (predicted)', 'Typhimurium (Predicted)', 'I',
 * 'Enterica Subsp. Enterica Serovar' and, for 16,220 genomes, nothing at all
 * — a filter built from those values offers a list of near-duplicates and
 * misses a third of the collection. The lineage is both cleaner and more
 * complete, and it cannot disagree with itself.
 *
 * `senterica` keeps SISTR's call untouched; there the serovar is the thing
 * being reported, not a label derived from a lineage.
 *
 * @param {object} row Harmonised row.
 * @returns {string|null} 'Typhimurium', 'Enteritidis', or null.
 */
export function intsSerovar(row) {
  const lineage = intsLineage(row) ?? '';
  if (lineage.startsWith('iTYM')) return 'Typhimurium';
  if (lineage.startsWith('iENT')) return 'Enteritidis';
  return null;
}

/**
 * What the dashboard shows in the Pathotype filter.
 *
 * The pathotype alone — 'EHEC', not 'E. coli - EHEC'. That is how the
 * published database spells them, and the prefix says nothing the dashboard
 * does not already know: these are E. coli collections.
 *
 * It also lets EIEC sit beside the rest. EIEC reaches us two ways now,
 * Enterobase's own call and the LIN code, which types genomes Enterobase
 * left blank; writing the bare pathotype means the LIN-code ones carry the
 * same label without claiming Enterobase typed them.
 *
 * A Pathovar naming two pathotypes is left exactly as Enterobase wrote it.
 * Neither decoli nor shige admits those, and on the plain ecoli dashboard an
 * ambiguous call should look ambiguous rather than be flattened to one of
 * its halves.
 *
 * @param {object} row Harmonised row.
 * @param {object} columns Column map.
 * @returns {string|null} The value to publish, or null to leave it alone.
 */
export function canonicalPathovar(row, columns) {
  const pathotypes = pathotypesOf(row, columns);
  return pathotypes.length === 1 ? pathotypes[0] : null;
}

/** Written out because three rules turn on this one pathotype. */
const EIEC = 'EIEC';

/** Where the LIN code is written, per shared/fieldNames.js. */
const LINCODE_FIELD = 'LINcode';

/** Enterobase's way of saying it did not determine a Pathovar. */
const NOT_DETERMINED = 'ND';

const serovarOf = (row, columns) => str(row[columns.serovar]).toLowerCase();

/**
 * Whether a serovar is the named one.
 *
 * Enterobase qualifies a call it inferred rather than read off a submission,
 * as in 'Paratyphi A (predicted)', so the name is matched as a whole word and
 * anything after it is allowed. A prefix alone is not enough: 'Paratyphi B'
 * must not answer to 'paratyphi'.
 */
const serovarIs = (serovar, name) => serovar === name || serovar.startsWith(`${name} `);
const stOf = (row, columns) => str(row[columns.mlst]);

/**
 * The AMRnet collections built from an Enterobase database.
 *
 * `belongs` decides membership. `lineage` names the lineage, and may return
 * null — a genome with no lineage is still in the collection.
 */
export const ENTEROBASE_COLLECTIONS = {
  ecoli: {
    database: 'ecoli',
    describes: 'Every genome in the download that is not Shigella.',
    lineageDescription: 'Labelled by 7-locus sequence type (ST).',
    // The E. coli dashboard is E. coli; Shigella has its own collection.
    belongs: (row, columns) => !isShigella(row, columns),
    // "Lineages are labeled by 7-locus sequence type (ST)." — docs/ecoli.rst
    lineage: (row, columns) => {
      const st = stOf(row, columns);
      return st === '' ? null : `ST${st}`;
    },
  },

  decoli: {
    database: 'ecoli',
    describes: `Genomes carrying a diarrhoeagenic pathotype (${DECOLI_PATHOTYPES.join(', ')}).`,
    lineageDescription: 'Labelled by the pathovar followed by the 7-locus ST.',
    belongs: (row, columns) => pathotypesOf(row, columns).length === 1,
    // "labeled by the pathovar followed by the (7-locus) ST" — docs/decoli.rst
    lineage: (row, columns) => {
      const [pathotype] = pathotypesOf(row, columns);
      const st = stOf(row, columns);
      if (!pathotype) return null;
      return st === '' ? pathotype : `${pathotype} ST${st}`;
    },
  },

  shige: {
    database: 'ecoli',
    describes: 'Shigella genomes, plus EIEC — which is also in Diarrhoeagenic E. coli, so the two overlap.',
    lineageDescription:
      "S. sonnei is monophyletic and labelled 'S. sonnei'. Other Shigella are labelled by species and HC400 cluster. EIEC is labelled by ST.",
    belongs: (row, columns) => shigeMember(row, columns),
    // "S. sonnei are monophyletic and labelled as lineage 'S. sonnei'. For
    //  other Shigella, lineages are labeled by the species followed by the
    //  HC400 cluster ID. EIEC lineages are labeled by ST." — docs/shige.rst
    lineage: (row, columns) => {
      if (isShigella(row, columns)) {
        const species = shigellaSpecies(row, columns);
        if (species === 'S. sonnei') return 'S. sonnei';
        const hc400 = str(row.HC400);
        if (!species) return null;
        return hc400 === '' ? species : `${species} ${hc400}`;
      }
      const st = stOf(row, columns);
      return st === '' ? 'EIEC' : `EIEC ST${st}`;
    },
  },

  senterica: {
    database: 'senterica',
    describes: `S. enterica subsp. enterica (HC2850=${SUBSP_ENTERICA_HC2850}), excluding the typhoidal serovars (${TYPHOIDAL_SEROVARS.join(', ')}).`,
    lineageDescription: 'Labelled by 7-locus sequence type (ST).',
    // "all genomes classified as S. enterica subsp. enterica (HC2850=2), and
    //  excluding all genomes with predicted serotype Typhi or Paratyphi
    //  A/B/C" — docs/senterica.rst
    belongs: (row, columns) => {
      if (Number(str(row.HC2850)) !== SUBSP_ENTERICA_HC2850) return false;
      const serovar = serovarOf(row, columns);
      return !TYPHOIDAL_SEROVARS.some(excluded => serovarIs(serovar, excluded));
    },
    // "Lineages are labeled by 7-locus sequence type (ST)." — docs/senterica.rst
    lineage: (row, columns) => {
      const st = stOf(row, columns);
      return st === '' ? null : `ST${st}`;
    },
  },

  sentericaints: {
    database: 'senterica',
    describes: `Invasive lineages of the non-typhoidal serotypes (${INTS_SEROVARS.join(', ')}).`,
    lineageDescription: 'Named from HC150, and for ST313-L2 from HC150 and HC50 together.',
    // docs/sentericaints.rst says this two ways. One paragraph: "currently
    // includes all genomes identified as serotype Typhimurium or
    // Enteritidis". The other, narrower: "populated with data from specific
    // Salmonella enterica lineages that are associated with invasive disease
    // in low-income countries; namely serotype Typhimurium (ST19, ST313 and
    // sublineages thereof) and Enteritidis (Central/Eastern and West African
    // clades)".
    //
    // The curators have settled it: the narrower one. A Typhimurium or
    // Enteritidis genome in none of the seven invasive lineages is not iNTS,
    // and belongs to `senterica` instead — which it already joins, being
    // subsp. enterica and non-typhoidal. So the HC150 lineage decides
    // membership here, and a genome with no lineage label is not a member.
    belongs: row => intsLineage(row) !== null,
    lineage: row => intsLineage(row),
    // The iNTS dashboard filters and plots by GENOTYPE, and for this
    // collection the genotype curators want is the lineage, not the
    // 7-locus ST — the published database does the same, which is why its
    // summary reports seven genotypes rather than thousands of STs. Every
    // other collection, senterica included, keeps the bare ST, so this is
    // the one exception.
    //
    // Declaring these makes catalogue copy the row: a genome here is also in
    // senterica, which must keep showing ST19 and its own serotype.
    overrides: (row, columns) => ({
      [CANONICAL.genotype]: intsLineage(row),
      [columns.serovar]: intsSerovar(row),
    }),
  },

  // Not yet a published collection: asked for on the dev database only, so it
  // is built and exported but wired into no route. There is no docs/*.rst to
  // quote here, unlike every collection above, so the definition below is the
  // only statement of what it holds.
  sentericaparatyphia: {
    database: 'senterica',
    describes: `S. enterica serovar Paratyphi A (serovar ${PARATYPHI_A_SEROVAR}).`,
    lineageDescription: 'Labelled by 7-locus sequence type (ST).',
    // Membership is the serovar alone, the way `sentericaints` is defined, not
    // serovar plus HC2850 the way `senterica` is. Paratyphi A is subsp.
    // enterica, so the clustering would agree where it exists — but requiring
    // it would silently drop every strain whose cgMLST ST has no HierCC, and
    // this collection is the serovar, not a slice of the clustering.
    belongs: (row, columns) => serovarIs(serovarOf(row, columns), PARATYPHI_A_SEROVAR),
    // ST, matching `senterica`. Paratyphi A has a genotyping scheme of its own
    // (Paratype) which would label lineages better, but nothing in the
    // download carries it, so this is not a choice between the two.
    lineage: (row, columns) => {
      const st = stOf(row, columns);
      return st === '' ? null : `ST${st}`;
    },
  },
};

/**
 * Collections taken one-to-one from a Pathogenwatch organism.
 *
 * No split is needed: each Pathogenwatch download is already one AMRnet
 * collection. Listed so the catalogue stage can be called uniformly.
 */
export const PATHOGENWATCH_COLLECTIONS = ['styphi', 'kpneumo', 'ngono', 'saureus', 'strepneumo'];
