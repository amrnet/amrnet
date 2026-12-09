/**
 * Column maps: upstream field names in, AMRnet field names out.
 *
 * The dashboard reads a fixed set of names off every genome — COUNTRY_ONLY,
 * DATE, GENOTYPE, NAME, TRAVEL and the organism-specific resistance columns —
 * so the transform has to emit those regardless of what the upstream file
 * calls them.
 *
 * The Enterobase names are taken from the "Data ingestion - Enterobase" Miro
 * board, which names them explicitly. The Pathogenwatch names were a
 * placeholder until 8 December 2026 and are now read off real exports: the
 * CSVs under pf-webspyder/downloads, whose metadata.csv carries
 *
 *    Genome ID, Genome Name, Citation, Date, ENA Tax ID, Country Code,
 *    Country, City/region, Collection date, Host, Host status, Isolation
 *    source, Environmental sample, Experiment accession, Secondary sample
 *    accession, Sample alias, Host sex, Collected by
 *
 * .. warning::
 *
 *    Two of those are not what their names suggest. `Country` is blank on the
 *    rows sampled while `Country Code` holds an ISO two-letter code, so
 *    COUNTRY_ONLY has to come from the code and be expanded to a name — the
 *    dashboard filters on names like "Nigeria", not "NG". And `Collection
 *    date` is blank while `Date` holds a bare year.
 */

/**
 * The column every Pathogenwatch export is keyed by.
 *
 * `Genome ID` holds the genome's uuid — `hvfEFDhuCJMdgkTFxpARqQ`, the same
 * value the search and details endpoints return — so it joins the per-genome
 * details to metadata.csv, mlst.csv, kleborate.csv and the rest. It is the
 * only identifier that is stable across all of them: `Genome Name` is a
 * biosample accession in Always-on but an assembly accession or an internal
 * lab name in older records.
 */
export const PATHOGENWATCH_KEY = 'Genome ID';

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
    // Enterobase names every assembled strain, so the sample accession is
    // both the identity and the thing duplicates are counted on.
    identity: 'Sample_accessions',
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
  pathogenwatch: {
    // The uuid, which every genome has and which the API serves for all of
    // them. No accession column can be the identity here, because none is
    // filled everywhere. Counted in the published collections on
    // 9 December 2026:
    //
    //                      Secondary sample accession   Sample accession
    //   kpneumo  48,158                             0             47,077
    //   saureus  40,122                             0             39,438
    //   spneumo  35,604                        35,604             35,604
    //
    // 'Secondary sample accession' is what this map used to derive the id
    // from, and it is empty for all 88,280 K. pneumoniae and S. aureus
    // genomes, so every one of them hashed the empty string to the same id.
    // 'Sample accession' is the better column but still leaves 1,081 and 684
    // of them sharing one.
    identity: PATHOGENWATCH_KEY,
    // Still read, but only to count duplicates: two uuids can be the same
    // biological sample, and the board asked for those to be flagged rather
    // than deleted. Whichever of the two is filled, the better-filled first.
    accession: ['Sample accession', 'Secondary sample accession'],
    // Either column, whichever is filled: they are never both.
    country: ['Country', 'Country Code'],
    collectionDate: 'Date',
    mlst: 'ST',
    // serotype.csv does carry a Serotype for S. pneumoniae, but the serovar
    // rule is Salmonella's — it reads SISTR1 Serovar to settle a serotype
    // name. Pointing it at a pneumococcal serotype would apply Salmonella
    // reasoning to a different thing entirely.
    serovar: null,
    labContact: 'Collected by',
    sourceNiche: 'Isolation source',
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
