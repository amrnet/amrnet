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
  purpose: 'PURPOSE OF SAMPLING',
  travel: 'TRAVEL',
};

/**
 * The collections whose genomes a curator has been through.
 *
 * Only these two. Everything else AMRnet publishes is an unreviewed upstream
 * download, which is what PURPOSE OF SAMPLING records.
 */
export const CURATED_COLLECTIONS = ['styphi', 'ngono'];

/**
 * What PURPOSE OF SAMPLING holds on a collection nobody has curated.
 *
 * The value is Pathogenwatch's own wording, and the existing published saureus
 * collection carries it on all 40,122 documents with no other value, so this
 * is not a new vocabulary — it is the one the field already uses.
 */
export const PURPOSE_UNCURATED = 'Non Targeted [Other]';

/**
 * The sampling purpose a collection publishes, or null when a curator decides.
 *
 * styphi and ngono are curated, so the engine must not write over whatever
 * their curation says. Every other collection gets the uncurated value until
 * it is curated in turn, at which point this is where that changes.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {string|null} The value to write, or null to leave the field alone.
 */
export function purposeOfSampling(organism) {
  return CURATED_COLLECTIONS.includes(organism) ? null : PURPOSE_UNCURATED;
}

/**
 * What each collection's GENOTYPE is, and how it is written.
 *
 * GENOTYPE is the field the dashboard groups by — every genotype plot, the map
 * legend and the convergence graph read it — and the engine has never written
 * it. What it holds in the published collections, counted on 9 December 2026:
 *
 *   styphi      14,100   0, 0.0.1, 4.3.1.1.EA1   Genotyphi genotype
 *   kpneumo     48,158   ST1, ST10-1LV           7-locus ST
 *   senterica  502,789   ST-1, ST-10             7-locus ST
 *   ecoli      339,817   ST-1, ST-102            7-locus ST
 *   decoli     371,636   ST1, ST10               7-locus ST
 *   shige      167,888   ST-1, ST-102            7-locus ST
 *   ngono       29,365   ST10241                 7-locus ST
 *   saureus     40,122   ST1, ST10               7-locus ST
 *   strepneumo  35,604   ST1, ST100              7-locus ST
 *
 * So S. Typhi groups by Genotyphi's scheme and the other eight by the
 * seven-locus ST — but the prefix differed between collections of the same
 * organism: ST-1 in senterica, ecoli and shige, ST1 in decoli, kpneumo and
 * the rest. One ST is now written one way everywhere, `ST` with no hyphen:
 * it is how the literature writes it (ST131, ST258, ST313), it is what five
 * of the eight ST collections already publish, and it is what the client's
 * own fixtures and its commented-out ST lists use.
 *
 * That relabels the 1,010,494 documents in senterica, ecoli and shige when
 * they are next published — ST-313 becomes ST313. Nothing reads the prefix:
 * the genotype palette is built from whichever values a collection holds,
 * the shige lineage label deliberately never falls back to an ST, and no
 * genotype value is hardcoded outside tests. So the change is to the label a
 * curator and a reader see, not to anything that parses it.
 *
 * Two things in the published values this does not reproduce either:
 *
 *   - A blank MLST currently comes out as the bare prefix, `ST` or `ST-`:
 *     265 documents across senterica, ecoli and shige are labelled with a
 *     prefix and no value. Here a blank gives a blank.
 *   - Where Pathogenwatch finds a profile it has no ST for, it answers with a
 *     hash of the profile instead of a number, and that is what the ST column
 *     and the report both say. It flows through as the genotype, which is
 *     what the published collections do too: 1,487 S. aureus genomes (3.7%),
 *     477 S. pneumoniae (1.3%) and 126 N. gonorrhoeae (0.4%). Each is then
 *     its own genotype of one. Whether those should instead share a label
 *     like 'unassigned' is a question for a curator, not something to decide
 *     by writing it one way here.
 */

/** How one ST is written, in every collection that groups by one. */
export const ST_PREFIX = 'ST';

export const GENOTYPE_RULES = {
  // Not the ST: Genotyphi's own scheme, which is what 'H58' is a value of.
  styphi: { column: 'Genotype' },
  kpneumo: { mlst: true },
  ngono: { mlst: true },
  saureus: { mlst: true },
  strepneumo: { mlst: true },
  decoli: { mlst: true },
  senterica: { mlst: true },
  sentericaints: { mlst: true },
  sentericaparatyphia: { mlst: true },
  ecoli: { mlst: true },
  shige: { mlst: true },
};

/** Columns the harmonisation rules need, by upstream source. */
export const SOURCE_COLUMNS = {
  enterobase: {
    // Counted across the whole download on 9 December 2026:
    //                              rows   no accession   no barcode
    //   senterica                828,353        165,134            0
    //   ecoli                    479,752         82,981            0
    //
    // So 248,115 of the 1,308,105 strains, 19%, carry no sample accession —
    // Enterobase names every assembled strain, but the submitter's accession
    // is often missing. Hashed as the identity they all share one id and a
    // release would publish them as a single document, which is the same
    // break the Pathogenwatch collections had before the uuid.
    //
    // The barcode is Enterobase's own permanent name for a strain and is
    // never absent. `Uberstrain` first because it is a column the strain
    // export already has; in the API the two are the same value in all
    // 1,308,105 rows, so a downloaded strain answers to either.
    //
    // Repeated barcodes are the same strain served twice by a paging run —
    // 118 in senterica and 67 in E. coli, differing only in `sts` — and
    // identifying by barcode collapses each pair to one document, which is
    // what one strain should be.
    identity: ['Uberstrain', 'Strain_barcode'],
    // The biological accession stays what duplicates are counted on, so two
    // submissions of one isolate are still flagged for a curator.
    accession: 'Sample_accessions',
    country: 'Country',
    collectionDate: 'Collection_date',
    mlst: 'MLST_Achtman',
    serovar: 'Serotype',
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
    // Either column, whichever is filled: they are never both. 'country' in
    // lower case is a third spelling that some submissions use and the others
    // leave empty: it names a country for 696 K. pneumoniae genomes that the
    // country rule was excluding, and they are mostly the places this project
    // exists for — Zambia 256, Ethiopia 95, Nigeria 83, Pakistan 67, Rwanda
    // 20, Malawi 15, The Gambia 8. 'region' and 'city/region' are left out:
    // a region is not a country.
    country: ['Country', 'Country Code', 'country'],
    // 'Date' first, so a genome that has it reads exactly as before.
    //
    // 'Collection date' is a second spelling, and it is not rare: of the 70,527
    // K. pneumoniae genomes the date rule excluded, 38,408 have one and 37,705
    // of those parse, with ordinary surveillance years (2018=4,740, 2019=4,027,
    // 2016=3,962). Reading only 'Date' is what made nearly half the collection
    // look undated. 'collection date' in lower case adds 568 more.
    collectionDate: ['Date', 'Collection date', 'collection date'],
    mlst: 'ST',
    // serotype.csv does carry a Serotype for S. pneumoniae, but the serovar
    // rule is Salmonella's — it reads the SISTR Serotype to settle a serovar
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
 * Columns that belong to one collection rather than to a whole source.
 *
 * The source maps above describe a download; these describe a collection
 * within it. N. gonorrhoeae is the only one that needs any, because its
 * curation protocol reads typing schemes no other organism has.
 *
 * Every entry is a list of spellings rather than one name, because no
 * gonococcus download exists on disk to check against: the collection was
 * built from a Pathogenwatch collection export merged by hand (mlst, ngmast,
 * ngstar and amrsearch files joined on 'Genome Name', which suffixes the
 * repeated 'ST' column as 'ST_mlst' and 'ST_ngstar'). An engine download may
 * well spell them differently, so the rules accept either form and the first
 * reload should confirm which one arrives.
 */
export const ORGANISM_COLUMNS = {
  ngono: {
    // Its own ST, under both the merged and the plain spelling.
    mlst: ['ST', 'ST_mlst'],
    ngstar: ['ST_ngstar', 'NG-STAR', 'ngstar'],
    ngmast: ['NG-Mast', 'NG-MAST', 'ngmast'],
    // The PMID. 'literaturelink' is what the Pathogenwatch collection export
    // calls it; 'PMID' is what the published collection ended up holding, for
    // 96.6% of genomes. Absent from the API downloads the engine makes for
    // kpneumo, saureus and strepneumo.
    literatureLink: ['literaturelink', 'PMID', 'Literature link'],
    // Already present for 61.8% of the published collection. The protocol
    // fills the blanks from 'Project accession' before counting studies.
    study: ['Study accession', 'Project accession'],
  },
  styphi: {
    // Pathogenwatch's Typhi metadata names the scheme in the column. Typhi is
    // grouped by its Genotyphi genotype, so this is not what places a genome —
    // see 'genotype-blank' — but reading the right column keeps a future
    // reload from recording an ST of nothing.
    mlst: ['ST', 'MLST ST (EnteroBase)'],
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
  senterica: ['senterica', 'sentericaints', 'sentericaparatyphia'],
  ecoli: ['ecoli', 'decoli', 'shige'],
};

/** Which upstream database each AMRnet collection is built from. */
export const ORGANISM_SOURCE = {
  styphi: 'pathogenwatch',
  kpneumo: 'pathogenwatch',
  ngono: 'pathogenwatch',
  senterica: 'enterobase',
  sentericaints: 'enterobase',
  sentericaparatyphia: 'enterobase',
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
  // Source first, then the collection's own, then the caller's.
  return { ...SOURCE_COLUMNS[source], ...(ORGANISM_COLUMNS[organism] ?? {}), ...overrides };
}
