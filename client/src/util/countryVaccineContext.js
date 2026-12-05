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

/** Lower-case, strip punctuation and any parenthesised qualifier. */
function canonical(name) {
  return (name ?? '')
    .toString()
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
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
  russia: 'Russian Federation',
  'south korea': 'Korea, Rep.',
  'republic of korea': 'Korea, Rep.',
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
 * Territories and disputed entities our data reports but the World Bank does
 * not classify. Listed explicitly so they are excluded knowingly rather than
 * appearing as an unresolved-name warning on every load.
 *
 * Guadeloupe is an overseas department of France; Taiwan is not a World Bank
 * member. Neither has its own income classification or WUENIC series.
 */
const NOT_CLASSIFIED = new Set(['taiwan', 'guadeloupe', 'reunion', 'martinique', 'french guiana', 'mayotte']);

const BY_CANONICAL_NAME = {};
Object.values(reference.countries).forEach(entry => {
  BY_CANONICAL_NAME[canonical(entry.name)] = entry;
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
  return NOT_CLASSIFIED.has(canonical(name));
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
