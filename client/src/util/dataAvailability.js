/**
 * Work out, country by country, which of the three data streams a comparison
 * between genomic and phenotypic AMR actually needs, and where they overlap in
 * time.
 *
 * The three streams:
 *   1. Genomes          — AMRnet's own collection (country and year of isolate)
 *   2. Phenotypic AMR   — WHO GLASS, via the GHO OData indicators
 *   3. Antibiotic use   — WHO GLASS-AMC total consumption, via GHO
 *
 * Everything here is pure: it takes the rows the dashboard already holds and
 * returns counts. Nothing is fetched, nothing is cached, and no figure is
 * hard-coded, so the numbers move when the data is refreshed rather than
 * going stale in a snapshot.
 *
 * Sources, with the retrieval wiring:
 *   WHO Global Health Observatory OData API — https://ghoapi.azureedge.net/api
 *     licence CC BY-NC-SA 3.0 IGO. Fetched by client/src/data/glass_data.js.
 *   AMRnet genome collection — the dashboard's own data for the selected
 *     organism, as loaded into state.graph.rawOrganismData.
 */
import { countryContext, exclusionReason } from './countryVaccineContext';

/**
 * A country needs enough genomes before a resistance proportion from them
 * means anything. Twenty is the threshold the dashboard already uses for
 * country-level resistance frequencies elsewhere; ten per year is the weakest
 * figure worth putting against a single year's phenotypic value.
 */
export const MIN_GENOMES_TOTAL = 20;
export const MIN_GENOMES_PER_YEAR = 10;

/**
 * The WHO GHO indicators that carry a country-level phenotypic resistance
 * series, per AMRnet organism.
 *
 * This list is short because WHO's own published set is short. Checked against
 * the full GHO indicator catalogue (3,095 indicators): the only pathogen-level
 * phenotypic AMR indicators published are E. coli (3GC), MRSA, and the WHO-GASP
 * gonococcus series. There is no Klebsiella, pneumococcus, Salmonella or
 * Shigella indicator, so for those organisms no WHO country-level comparator
 * exists at all — which is a gap in what is published, not in AMRnet.
 */
export const WHO_PHENOTYPIC_INDICATORS = {
  ecoli: [
    {
      code: 'AMR_INFECT_ECOLI',
      key: 'ecoli_3gc',
      label: 'E. coli bloodstream infection resistant to third-generation cephalosporins',
    },
  ],
  saureus: [{ code: 'AMR_INFECT_MRSA', key: 'mrsa', label: 'Methicillin-resistant S. aureus bloodstream infection' }],
  ngono: [
    { code: 'GASPRSCIP', key: 'ng_ciprofloxacin', label: 'N. gonorrhoeae, ciprofloxacin resistance' },
    { code: 'GASPRSAZM', key: 'ng_azithromycin', label: 'N. gonorrhoeae, azithromycin resistance' },
    { code: 'GASPRSCRO', key: 'ng_ceftriaxone', label: 'N. gonorrhoeae, ceftriaxone decreased susceptibility' },
    { code: 'GASPRSCFM', key: 'ng_cefixime', label: 'N. gonorrhoeae, cefixime decreased susceptibility' },
  ],
};

/** The WHO indicators available for an organism, possibly none. */
export function whoPhenotypicFor(organism) {
  return WHO_PHENOTYPIC_INDICATORS[organism] ?? [];
}

/**
 * Where each stream comes from, for the help icons. Shaped for
 * CitationTooltip, which takes either a key into the vaccine REFERENCES table
 * or an object like these.
 */
export const DATA_SOURCES = {
  genomes: {
    label: 'AMRnet genome collection',
    detail:
      'Public genomes curated by AMRnet for the selected organism, counted by country of isolation and year. Country and year are the submitter-provided metadata; genomes with no usable country are excluded and reported separately.',
    url: 'https://amrnet.readthedocs.io',
  },
  phenotypic: {
    label: 'WHO Global Health Observatory, GLASS resistance indicators',
    detail:
      'Country-level phenotypic resistance published by WHO through the GHO OData API. WHO publishes such indicators for E. coli, S. aureus and N. gonorrhoeae only; no indicator exists for Klebsiella, pneumococcus, Salmonella or Shigella. Licence CC BY-NC-SA 3.0 IGO.',
    url: 'https://www.who.int/data/gho/data/themes/topics/global-antimicrobial-resistance-and-use-surveillance-system-glass-database',
  },
  consumption: {
    label: 'WHO GLASS-AMC, indicator GLASSAMC_TC',
    detail:
      'Total use of antibacterials, DDD per 1000 inhabitants per day. This is total consumption only: WHO publishes a breakdown by AWaRe category (Access, Watch, Reserve, Other) but not by antibiotic class, so national use cannot be matched to the drug a resistance figure refers to. Licence CC BY-NC-SA 3.0 IGO.',
    url: 'https://www.who.int/data/gho/data/indicators/indicator-details/GHO/total-antibiotic-consumption',
  },
  countryCodes: {
    label: 'World Bank country classifications',
    detail:
      'Used to resolve the country names in our genome data to ISO3 codes so they join to WHO data, which is keyed on ISO3. Licence CC BY 4.0.',
    url: 'https://datahelpdesk.worldbank.org/knowledgebase/articles/906519',
  },
};

const toYear = value => {
  const year = parseInt(value, 10);
  return Number.isFinite(year) && year > 1900 && year < 2100 ? year : null;
};

/**
 * Collapse genome rows onto ISO3 countries, counting by year.
 *
 * Returns the resolved countries plus, separately, the values that could not
 * be used and why. Those two lists are the point of the exercise as much as
 * the counts: a denominator that quietly shrank is not evidence of anything.
 */
export function summariseGenomes(rows) {
  const byIso3 = new Map();
  const excluded = new Map();
  const unresolved = new Map();
  const collapsed = new Map();

  (rows ?? []).forEach(row => {
    const value = row?.COUNTRY_ONLY;
    if (!value) return;

    const entry = countryContext(value);
    if (!entry) {
      const reason = exclusionReason(value);
      const target = reason ? excluded : unresolved;
      const current = target.get(value) ?? { value, count: 0, reason };
      current.count += 1;
      target.set(value, current);
      return;
    }

    let country = byIso3.get(entry.iso3);
    if (!country) {
      country = { iso3: entry.iso3, name: entry.name, genomes: 0, genomesByYear: new Map() };
      byIso3.set(entry.iso3, country);
    }
    country.genomes += 1;

    // Track every spelling that fed this country, so the interface can say the
    // UK figure is the eight spellings added together rather than one of them.
    const spellings = collapsed.get(entry.iso3) ?? new Set();
    spellings.add(value);
    collapsed.set(entry.iso3, spellings);

    const year = toYear(row?.DATE);
    if (year !== null) country.genomesByYear.set(year, (country.genomesByYear.get(year) ?? 0) + 1);
  });

  byIso3.forEach((country, iso3) => {
    const spellings = [...(collapsed.get(iso3) ?? [])].sort();
    country.spellings = spellings;
    country.genomeYears = new Set(country.genomesByYear.keys());
    country.genomeYearsQualifying = new Set(
      [...country.genomesByYear.entries()].filter(([, n]) => n >= MIN_GENOMES_PER_YEAR).map(([year]) => year),
    );
  });

  const bySize = (a, b) => b.count - a.count;
  return {
    byIso3,
    excluded: [...excluded.values()].sort(bySize),
    unresolved: [...unresolved.values()].sort(bySize),
    // Countries our data spells more than one way. Reported because each extra
    // spelling splits one country's genomes into fragments that can each fall
    // under a minimum-sample threshold.
    multipleSpellings: [...collapsed.entries()]
      .filter(([, set]) => set.size > 1)
      .map(([iso3, set]) => ({ iso3, name: byIso3.get(iso3)?.name, spellings: [...set].sort() }))
      .sort((a, b) => b.spellings.length - a.spellings.length),
  };
}

/**
 * Years present per ISO3 in a GHO indicator series.
 * GHO records carry ISO3 in `countryCode`, so this joins without name matching.
 */
export function yearsByCountry(records) {
  const map = new Map();
  (records ?? []).forEach(record => {
    const year = toYear(record?.year);
    if (year === null || !record?.countryCode) return;
    const set = map.get(record.countryCode) ?? new Set();
    set.add(year);
    map.set(record.countryCode, set);
  });
  return map;
}

const intersect = (a, b) => [...a].filter(value => b.has(value)).sort((x, y) => x - y);

/**
 * Join the three streams and classify every country our genome data covers.
 *
 * `phenotypicByIndicator` is a map of indicator key -> GHO records, so a
 * country can be credited for the specific pathogen-drug pairs it reports
 * rather than a single yes/no.
 */
export function buildAvailability({ genomeRows, phenotypicByIndicator = {}, consumptionRecords = [] }) {
  const genomes = summariseGenomes(genomeRows);
  const consumptionYears = yearsByCountry(consumptionRecords);
  const phenotypicYears = Object.fromEntries(
    Object.entries(phenotypicByIndicator).map(([key, records]) => [key, yearsByCountry(records)]),
  );
  const indicatorKeys = Object.keys(phenotypicYears);

  const countries = [...genomes.byIso3.values()].map(country => {
    const perIndicator = indicatorKeys
      .map(key => ({ key, years: phenotypicYears[key].get(country.iso3) ?? new Set() }))
      .filter(entry => entry.years.size > 0);

    const phenotypicAllYears = new Set();
    perIndicator.forEach(entry => entry.years.forEach(year => phenotypicAllYears.add(year)));
    const consumption = consumptionYears.get(country.iso3) ?? new Set();

    const hasGenomes = country.genomes >= MIN_GENOMES_TOTAL;
    const hasPhenotypic = phenotypicAllYears.size > 0;
    const hasConsumption = consumption.size > 0;

    // A shared year is one where all three streams report. Without one, the
    // three numbers describe different periods and comparing them compares
    // different epidemics.
    const sharedYears = intersect(intersect(country.genomeYears, phenotypicAllYears), consumption);
    const sharedYearsQualifying = sharedYears.filter(year => country.genomeYearsQualifying.has(year));

    return {
      ...country,
      indicators: perIndicator.map(entry => ({ key: entry.key, years: [...entry.years].sort((a, b) => a - b) })),
      phenotypicYears: [...phenotypicAllYears].sort((a, b) => a - b),
      consumptionYears: [...consumption].sort((a, b) => a - b),
      hasGenomes,
      hasPhenotypic,
      hasConsumption,
      streams: [hasGenomes, hasPhenotypic, hasConsumption].filter(Boolean).length,
      sharedYears,
      sharedYearsQualifying,
      comparable: hasGenomes && sharedYearsQualifying.length > 0,
    };
  });

  countries.sort(
    (a, b) =>
      b.streams - a.streams ||
      b.sharedYearsQualifying.length - a.sharedYearsQualifying.length ||
      b.genomes - a.genomes,
  );

  return {
    countries,
    byIso3: new Map(countries.map(country => [country.iso3, country])),
    excluded: genomes.excluded,
    unresolved: genomes.unresolved,
    multipleSpellings: genomes.multipleSpellings,
    hasAnyPhenotypic: indicatorKeys.length > 0,
  };
}

/**
 * The funnel from "we hold genomes" to "a comparison is actually possible".
 *
 * Each stage is a subset of the one above it, so the drop between two stages
 * is the cost of that one requirement.
 */
export function availabilityFunnel(countries) {
  const withGenomes = countries.filter(country => country.hasGenomes);
  const withPhenotypic = withGenomes.filter(country => country.hasPhenotypic);
  const withConsumption = withPhenotypic.filter(country => country.hasConsumption);
  const sameYear = withConsumption.filter(country => country.sharedYears.length > 0);
  const sameYearEnough = sameYear.filter(country => country.sharedYearsQualifying.length > 0);

  return [
    {
      key: 'genomes',
      label: `Genomes in AMRnet (at least ${MIN_GENOMES_TOTAL})`,
      count: withGenomes.length,
      detail: `${withGenomes.reduce((sum, c) => sum + c.genomes, 0).toLocaleString()} genomes`,
    },
    {
      key: 'phenotypic',
      label: 'and phenotypic resistance published by WHO',
      count: withPhenotypic.length,
      // Counted without requiring the stages above it. Each stage is a strict
      // subset of the one before, so once a stage reaches zero every later
      // stage does too — which would read as "this stream does not exist"
      // when it exists and simply cannot be reached. The independent count
      // says which of the two it is.
      independent: withPhenotypic.length,
      detail: 'any year, any pathogen-drug pair WHO publishes for this organism',
    },
    {
      key: 'consumption',
      label: 'and national antibiotic consumption',
      count: withConsumption.length,
      independent: withGenomes.filter(country => country.hasConsumption).length,
      detail: 'GLASS-AMC total use, any year',
    },
    {
      key: 'sameYear',
      label: 'and all three reporting in one shared year',
      count: sameYear.length,
      detail: 'without this the three numbers describe different periods',
    },
    {
      key: 'usable',
      label: `and at least ${MIN_GENOMES_PER_YEAR} genomes in that shared year`,
      count: sameYearEnough.length,
      detail: 'the countries where the comparison can actually be made',
    },
  ];
}

/** Bands for the availability map, coarsest distinction first. */
export const AVAILABILITY_BANDS = [
  { id: 'comparable', label: 'All three streams, shared year', colour: '#1b5e20' },
  { id: 'threeNoYear', label: 'All three, but no shared year', colour: '#9e9d24' },
  { id: 'two', label: 'Two streams', colour: '#ef6c00' },
  { id: 'genomesOnly', label: 'Genomes only', colour: '#c62828' },
  { id: 'tooFew', label: `Fewer than ${MIN_GENOMES_TOTAL} genomes`, colour: '#bdbdbd' },
];

export function bandOf(country) {
  if (!country) return null;
  if (!country.hasGenomes) return 'tooFew';
  if (country.comparable) return 'comparable';
  if (country.streams === 3) return 'threeNoYear';
  if (country.streams === 2) return 'two';
  return 'genomesOnly';
}
