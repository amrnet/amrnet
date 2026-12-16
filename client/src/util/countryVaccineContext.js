/**
 * Resolve the country names that appear in our genome data to the World Bank
 * / WHO country reference built by scripts/build-country-vaccine-context.mjs.
 *
 * Our COUNTRY_ONLY values come from several upstream pipelines and are not
 * normalised ("USA", "Viet Nam", "The Gambia", "United Kingdom (Scotland)"),
 * so the alias table below is deliberately generous. Anything it cannot
 * resolve is reported by unresolvedCountries() rather than silently dropped,
 * so a gap shows up in review instead of quietly shrinking a denominator.
 */
import reference from '../data/countryVaccineContext.json';

export const COUNTRY_REFERENCE_META = reference.meta;

/** Lower-case, strip punctuation and any parenthesised or bracketed qualifier. */
function canonical(name) {
  return (name ?? '')
    .toString()
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/[.,'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Names in our data that do not match the World Bank short name.
 * Left: what our pipelines emit. Right: the World Bank name.
 */
const ALIASES = {
  usa: 'United States',
  'united states of america': 'United States',
  us: 'United States',
  uk: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  // The four nations and the long-form name all appear in our genome data as
  // separate COUNTRY_ONLY values. Left unmapped they split one country into
  // eight, and each fragment can fall under a minimum-sample threshold.
  england: 'United Kingdom',
  scotland: 'United Kingdom',
  wales: 'United Kingdom',
  'northern ireland': 'United Kingdom',
  'great britain': 'United Kingdom',
  'united kingdom of great britain and northern ireland': 'United Kingdom',
  italia: 'Italy',
  'the netherlands': 'Netherlands',
  holland: 'Netherlands',
  'gaza strip': 'West Bank and Gaza',
  russia: 'Russian Federation',
  'south korea': 'Korea, Rep.',
  'republic of korea': 'Korea, Rep.',
  // Bare 'Korea' is ambiguous between the two Koreas, so the base-name index
  // deliberately refuses it. It is mapped here on the evidence: it occurs in
  // one organism only (Shigella, 11 genomes) alongside 'South Korea' in the
  // same collection, so it is a duplicate spelling and not the DPRK.
  korea: 'Korea, Rep.',
  'north korea': "Korea, Dem. People's Rep.",
  vietnam: 'Viet Nam',
  'viet nam': 'Viet Nam',
  laos: 'Lao PDR',
  'lao peoples democratic republic': 'Lao PDR',
  'czech republic': 'Czechia',
  slovakia: 'Slovak Republic',
  turkey: 'Turkiye',
  egypt: 'Egypt, Arab Rep.',
  iran: 'Iran, Islamic Rep.',
  syria: 'Syrian Arab Republic',
  yemen: 'Yemen, Rep.',
  venezuela: 'Venezuela, RB',
  'the gambia': 'Gambia, The',
  gambia: 'Gambia, The',
  'the bahamas': 'Bahamas, The',
  bahamas: 'Bahamas, The',
  'hong kong': 'Hong Kong SAR, China',
  macao: 'Macao SAR, China',
  macau: 'Macao SAR, China',
  'dem rep congo': 'Congo, Dem. Rep.',
  'democratic republic of the congo': 'Congo, Dem. Rep.',
  'democratic republic of congo': 'Congo, Dem. Rep.',
  'dr congo': 'Congo, Dem. Rep.',
  congo: 'Congo, Rep.',
  'republic of the congo': 'Congo, Rep.',
  'ivory coast': "Cote d'Ivoire",
  'cote divoire': "Cote d'Ivoire",
  kyrgyzstan: 'Kyrgyz Republic',
  'cape verde': 'Cabo Verde',
  swaziland: 'Eswatini',
  burma: 'Myanmar',
  'east timor': 'Timor-Leste',
  brunei: 'Brunei Darussalam',
  'saint lucia': 'St. Lucia',
  'saint kitts and nevis': 'St. Kitts and Nevis',
  'saint vincent and the grenadines': 'St. Vincent and the Grenadines',
  'west bank': 'West Bank and Gaza',
  palestine: 'West Bank and Gaza',
  'micronesia': 'Micronesia, Fed. Sts.',
  'central african rep': 'Central African Republic',
};

/**
 * Values our data reports that cannot be resolved to a country, with the
 * reason. Held as a map rather than a bare set so a panel can tell the reader
 * exactly what it dropped and why, instead of silently shrinking a
 * denominator or raising an unresolved-name warning on every load.
 *
 * Two different kinds sit here. Territories (Guadeloupe, Taiwan) are real
 * places the World Bank does not classify separately, so they have no income
 * group and no WUENIC series. The rest are not places at all: 'Antarctica' is
 * a placeholder for isolates with no usable origin, and 'Poland/Hungary'
 * names two countries at once, so neither can be assigned without guessing.
 */
export const EXCLUDED_COUNTRY_VALUES = {
  taiwan: 'Not classified by the World Bank; no separate income group or coverage series.',
  guadeloupe: 'Overseas department of France; not classified separately.',
  reunion: 'Overseas department of France; not classified separately.',
  martinique: 'Overseas department of France; not classified separately.',
  'french guiana': 'Overseas department of France; not classified separately.',
  mayotte: 'Overseas department of France; not classified separately.',
  jersey: 'Crown dependency; not classified separately.',
  'svalbard and jan mayen': 'Norwegian territory; not classified separately.',
  antarctica: 'Not a country. Used in our data for isolates with no usable country of origin.',
  'poland/hungary': 'Names two countries at once, so neither can be assigned without guessing.',
};

const BY_CANONICAL_NAME = {};
// Index on the World Bank short name, and additionally on the name with its
// qualifying suffix dropped ("Somalia, Fed. Rep." -> "somalia", "Korea, Rep."
// -> "korea"), because our pipelines emit the plain form. The short form is
// only registered where it is unambiguous: "Congo, Dem. Rep." and
// "Congo, Rep." both shorten to "congo", so neither claims it and an explicit
// alias decides. This keeps working when the World Bank renames a country,
// which it did for Somalia.
const baseNameClaims = {};
Object.values(reference.countries).forEach(entry => {
  BY_CANONICAL_NAME[canonical(entry.name)] = entry;
  const base = canonical(entry.name.split(',')[0]);
  if (base) (baseNameClaims[base] ??= []).push(entry);
});
Object.entries(baseNameClaims).forEach(([base, entries]) => {
  if (entries.length === 1 && !BY_CANONICAL_NAME[base]) BY_CANONICAL_NAME[base] = entries[0];
});

const resolveCache = new Map();

/** Country record for one of our display names, or null. */
export function countryContext(name) {
  if (!name) return null;
  if (resolveCache.has(name)) return resolveCache.get(name);

  const key = canonical(name);
  let entry = BY_CANONICAL_NAME[key] ?? null;

  if (!entry && ALIASES[key]) {
    entry = BY_CANONICAL_NAME[canonical(ALIASES[key])] ?? null;
  }
  // "United Kingdom (Scotland)" and friends: the parenthesised qualifier is
  // already stripped by canonical(), so this only catches leftover suffixes.
  if (!entry) {
    const base = key.replace(/\s+(england|scotland|wales|northern ireland).*$/, '').trim();
    if (base !== key) entry = BY_CANONICAL_NAME[base] ?? (ALIASES[base] ? BY_CANONICAL_NAME[canonical(ALIASES[base])] : null) ?? null;
  }

  resolveCache.set(name, entry);
  return entry;
}

export function isKnownUnclassified(name) {
  return canonical(name) in EXCLUDED_COUNTRY_VALUES;
}

/** Why a value was excluded, or null if it is not a knowingly excluded value. */
export function exclusionReason(name) {
  return EXCLUDED_COUNTRY_VALUES[canonical(name)] ?? null;
}

/** Names we could not resolve and have not knowingly excluded. */
export function unresolvedCountries(names) {
  return [...new Set(names)].filter(name => name && !countryContext(name) && !isKnownUnclassified(name)).sort();
}

export const INCOME_GROUPS = [
  { id: 'LIC', label: 'Low income', colour: '#b71c1c' },
  { id: 'LMC', label: 'Lower middle income', colour: '#ef6c00' },
  { id: 'UMC', label: 'Upper middle income', colour: '#1565c0' },
  { id: 'HIC', label: 'High income', colour: '#2e7d32' },
];

export const INCOME_GROUP_BY_ID = Object.fromEntries(INCOME_GROUPS.map(group => [group.id, group]));
