/**
 * Column maps: upstream field names in, AMRnet field names out.
 *
 * The dashboard reads a fixed set of names off every genome — COUNTRY_ONLY,
 * DATE, GENOTYPE, NAME, TRAVEL and the organism-specific resistance columns —
 * so the transform has to emit those regardless of what the upstream file
 * calls them.
 *
 * .. warning::
 *
 *    The Enterobase names below are taken from the "Data ingestion -
 *    Enterobase" Miro board, which names them explicitly. The Pathogenwatch
 *    names are a placeholder: AMRnet already ingests Pathogenwatch data, but
 *    by hand, and no sample download was available when this was written.
 *    Confirm them against a real export before trusting a dry run, and change
 *    them here rather than in the rules.
 */

/** Field names the dashboard reads. Do not rename without changing the client. */
export const AMRNET_FIELDS = {
  country: 'COUNTRY_ONLY',
  date: 'DATE',
  genotype: 'GENOTYPE',
  name: 'NAME',
  travel: 'TRAVEL',
};

/** Columns the harmonisation rules need, by upstream source. */
export const SOURCE_COLUMNS = {
  enterobase: {
    accession: 'Sample_accessions',
    country: 'Country',
    collectionDate: 'Collection_date',
    mlst: 'MLST_Achtman',
    serovar: 'SISTR1 Serovar',
    labContact: 'Lab Contact',
    sourceNiche: 'Source_niche',
    uberstrain: 'Uberstrain',
    name: 'Name',
    // Needed by the catalogue stage to split the download into collections.
    pathovar: 'Pathovar',
    species: 'Species',
  },
  // Placeholder — see the warning above.
  pathogenwatch: {
    accession: 'Sample_accessions',
    country: 'Country',
    collectionDate: 'Collection_date',
    mlst: 'MLST',
    serovar: null,
    labContact: 'Lab Contact',
    sourceNiche: 'Source',
    uberstrain: null,
    name: 'Genome Name',
    // A Pathogenwatch download is already one collection; nothing to split.
    pathovar: null,
    species: null,
  },
};

/**
 * The Enterobase databases AMRnet downloads, and the collections each yields.
 *
 * A download is per database, not per collection, so the real pipeline
 * harmonises a database once and then catalogues it. Passing 'senterica' or
 * 'ecoli' to harmonise() gives exactly the right rules for the whole download:
 * both Salmonella collections take the same column map and the same serovar
 * rule, and both E. coli collections take the common rules only.
 */
export const ENTEROBASE_DATABASES = {
  senterica: ['senterica', 'sentericaints'],
  ecoli: ['ecoli', 'decoli', 'shige'],
};

/** Which upstream database each AMRnet collection is built from. */
export const ORGANISM_SOURCE = {
  styphi: 'pathogenwatch',
  kpneumo: 'pathogenwatch',
  ngono: 'pathogenwatch',
  senterica: 'enterobase',
  sentericaints: 'enterobase',
  ecoli: 'enterobase',
  decoli: 'enterobase',
  shige: 'enterobase',
  saureus: 'pathogenwatch',
  strepneumo: 'pathogenwatch',
};

/**
 * Resolve the column map for an organism.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} [overrides] Per-call column overrides.
 * @returns {object} Column map.
 */
export function columnsFor(organism, overrides = {}) {
  const source = ORGANISM_SOURCE[organism];
  if (!source) {
    throw new Error(`columnsFor: unknown organism '${organism}'`);
  }
  return { ...SOURCE_COLUMNS[source], ...overrides };
}
