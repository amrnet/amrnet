/**
 * Canonical country names.
 *
 * The dashboard stores and aggregates country data under a single set of
 * English names — the ones used as keys in the World Atlas TopoJSON the map
 * draws from, and listed in client/src/util/countries.js. Upstream data uses
 * many spellings for the same country, so everything that reads a country off
 * a genome has to pass it through here first.
 *
 * This lives at the repository root, not under client/src, because the
 * ingestion engine needs the same mapping as the dashboard. If the two ever
 * disagree, genomes silently vanish from the map: the engine writes a name
 * the dashboard cannot match. One module, imported by both.
 *
 * Keep this file free of imports and of anything browser- or Node-specific.
 * It is loaded by webpack for the client and by Node for the server.
 */

/**
 * English region names for ISO 3166-1 alpha-2 codes.
 *
 * Pathogenwatch's metadata.csv records a country in one of two columns and
 * never both: of 86,898 S. pneumoniae rows, 51,294 carry only `Country Code`
 * as a two-letter code and 33,753 carry only `Country` as a name. Expanding
 * the codes here means both kinds reach the same canonical name.
 *
 * Intl is part of the language in both Node and the browser, so this keeps the
 * module free of imports, as its header requires, and avoids a hand-written
 * table of two hundred and forty-nine entries going stale.
 */
const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

/** Two letters, nothing else: an alpha-2 code rather than a country name. */
const ALPHA2 = /^[A-Za-z]{2}$/;

export function getCountryDisplayName(country) {
  if (country == null) return '';
  let trimmed = country.trim();

  // A two-letter value is a code, not a name. No canonical country name is
  // two letters long, so this cannot shadow one.
  if (ALPHA2.test(trimmed)) {
    try {
      const expanded = REGION_NAMES.of(trimmed.toUpperCase());
      // `of` echoes the input back when it knows no such region.
      if (expanded && expanded.toUpperCase() !== trimmed.toUpperCase()) trimmed = expanded;
    } catch {
      // An invalid code falls through unchanged and is reported as
      // unrecognised, which is what it is.
    }
  }

  switch (trimmed) {
    // Spellings Intl.DisplayNames returns that the map's list does not use.
    // Measured against all 126 codes in the Pathogenwatch exports: these four
    // are the ones whose expansion needs a canonical name. Guadeloupe (GP) and
    // Martinique (MQ) have no entry in the list at all, so they stay
    // unrecognised rather than being quietly folded into France, which would
    // move genomes on the map on nobody's authority.
    case 'Congo - Kinshasa':
      return 'Dem. Rep. Congo';
    case 'Congo - Brazzaville':
      return 'Congo';
    case 'Hong Kong SAR China':
      return 'Hong Kong';
    case 'Palestinian Territories':
      return 'Palestine';
    case 'Trinidad & Tobago':
      return 'Trinidad and Tobago';
    // The two Congos are different countries and must not be pooled. The
    // Democratic Republic of the Congo (ISO3 COD, Kinshasa) and the Republic
    // of the Congo (ISO3 COG, Brazzaville) each have their own entry in
    // countries.js and their own feature in world-50m.json, keyed on the
    // names returned here ('Dem. Rep. Congo' and 'Congo').
    case 'Democratic Republic of the Congo':
    case 'Democratic Republic of Congo':
    case 'DR Congo':
    case 'DRC':
    case 'Congo (Kinshasa)':
    case 'Congo-Kinshasa':
    case 'Zaire':
      return 'Dem. Rep. Congo';
    // Bare 'Congo' is ambiguous. It is read as the Republic of the Congo,
    // following the ISO 3166 and World Bank short name for COG, and matching
    // util/countryVaccineContext.js. No genome in any of the ten collections
    // currently uses it, or any other COG spelling, so this decides what
    // happens to the first one that arrives rather than reassigning data.
    case 'Republic of the Congo':
    case 'Republic of Congo':
    case 'Congo Republic':
    case 'Congo (Brazzaville)':
    case 'Congo-Brazzaville':
    case 'Congo':
      return 'Congo';
    case 'Channel Islands':
      return 'Jersey';
    case 'Czech Republic':
      return 'Czechia';
    case 'Central African Republic':
      return 'Central African Rep.';
    case 'Ivory Coast':
    case "Cote d'Ivoire":
    case "Côte d'Ivoire":
      return "Côte d'Ivoire";
    case 'East Timor':
      return 'Timor-Leste';
    case 'State of Palestine':
    case 'Gaza Strip':
    case 'Palestinian Territory':
    case 'West Bank':
    case 'Gaze':
      return 'Palestine';
    case 'Dominican Republic':
      return 'Dominican Rep.';
    case 'Viet Nam':
      return 'Vietnam';
    case 'Myanmar [Burma]':
    case 'Myanmar (Burma)':
      return 'Myanmar';
    case 'French Polynesia':
      return 'Fr. Polynesia';
    case 'The Netherlands':
    case 'Netherlands (Kingdom of the)':
      return 'Netherlands';
    case 'USA':
    case 'U.S.A.':
    case 'United States':
      return 'United States of America';
    case 'Cape Verde':
      return 'Cabo Verde';
    case 'Turks and Caicos Islands':
      return 'Turks and Caicos Is.';
    case 'United Kingdom (England/Wales/N. Ireland)':
    case 'United Kingdom (Scotland)':
    case 'United Kingdom of Great Britain and Northern Ireland':
    case 'Northern Ireland':
    case 'England':
    case 'Great Britain':
    case 'Scotland':
    case 'Ireland':
    case 'Wales':
    case 'UK':
    case 'Scotland, UK':
      return 'United Kingdom';
    case 'The Gambia':
      return 'Gambia';
    case 'Poland/Hungary':
      return 'Poland';
    case "Lao People's Democratic Republic":
      return 'Laos';
    case 'Syrian Arab Republic':
      return 'Syria';
    case 'United Republic of Tanzania':
      return 'Tanzania';
    case 'Türkiye':
      return 'Turkey';
    case 'Canada?':
      return 'Canada';
    case 'Cameroon ':
      return 'Cameroon';
    case 'Curacao':
    case 'Curaçao':
      return 'Curaçao';
    case 'Macedonia':
    case 'Republic of Macedonia':
    case 'FYROM':
      return 'North Macedonia';
    // 'West Bank' is handled by the Palestine group above; this branch only
    // needs the combined spelling.
    case 'West Bank and Gaza':
      return 'Palestine';
    case 'Russian Federation':
      return 'Russia';
    case 'Venezuela (Bolivarian Republic of)':
      return 'Venezuela';
    case 'Hong Kong SAR':
    case 'Hong Kong SAR, China':
      return 'Hong Kong';
    case 'Republic of Korea':
    case 'Korea, Republic of':
      return 'South Korea';
    case 'Iran (Islamic Republic of)':
      return 'Iran';
    case 'Bolivia (Plurinational State of)':
      return 'Bolivia';
    case 'Tanzania, United Republic of':
      return 'Tanzania';
    case 'Brunei Darussalam':
      return 'Brunei';
    case 'Eswatini':
    case 'Swaziland':
      return 'eSwatini';
    default:
      return trimmed;
  }
}
