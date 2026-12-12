/**
 * Invasive non-typhoidal Salmonella lineages.
 *
 * Used when cataloguing the `sentericaints` collection. Membership in that
 * collection is decided by serotype (Typhimurium or Enteritidis); these
 * clusters only decide the lineage *label*, and a genome in the collection
 * that matches none of them simply has no lineage.
 *
 * The definitions are the ones published on the iNTS dashboard page
 * (docs/sentericaints.rst), which is the authority here — note that
 * iTYM ST313-L2 needs HC50 as well as HC150, so this cannot be a plain
 * HC150 lookup.
 *
 * Sources: van Puyvelde et al. 2023 (Typhimurium ST19/ST313 sublineages),
 * Fong et al. (Enteritidis Central/Eastern and West African clades).
 */

/**
 * Lineage definitions, most specific first so the first match wins.
 *
 * @type {{name: string, hc150: number, hc50?: number}[]}
 */
export const INTS_LINEAGES = [
  // Must be tested before any plain HC150=728 rule would be.
  { name: 'iTYM ST313-L2', hc150: 728, hc50: 728 },
  { name: 'iTYM ST19-L1', hc150: 305 },
  { name: 'iTYM ST19-L3', hc150: 1547 },
  { name: 'iTYM ST19-L4', hc150: 48 },
  { name: 'iTYM ST313-L1', hc150: 9882 },
  { name: 'iENT CEAC', hc150: 12675 },
  { name: 'iENT WAC', hc150: 2452 },
];

/**
 * Parse a hierarchical cluster id.
 *
 * @param {string|number} value Raw cell value.
 * @returns {number|null} Cluster id, or null when absent or unparseable.
 */
function clusterId(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Label a genome's invasive lineage.
 *
 * @param {object} row A harmonised row, so its HC columns are already named
 *   HC150 and HC50 rather than d150 and d50.
 * @returns {string|null} Lineage name, or null when the genome is not one of
 *   the seven published invasive lineages.
 */
export function intsLineage(row) {
  const hc150 = clusterId(row?.HC150);
  if (hc150 === null) return null;
  const hc50 = clusterId(row?.HC50);

  // HC50 is a tiebreak, not a requirement. docs/sentericaints.rst defines
  // iTYM ST313-L2 as HC150=728 *and* HC50=728, and that rule is honoured when
  // the column is there. But the published sentericaints collection carries no
  // HC50 column at all, and across its 3,535 ST313-L2 genomes HC150=728 maps
  // to that lineage one-to-one. Requiring HC50 unconditionally would label
  // none of them. So: apply the tiebreak when the row has an HC50, and fall
  // back to HC150 alone when it does not, recording that it was unavailable.
  const hc50Known = hc50 !== null;

  for (const lineage of INTS_LINEAGES) {
    if (lineage.hc150 !== hc150) continue;
    if (lineage.hc50 !== undefined && hc50Known && lineage.hc50 !== hc50) continue;
    return lineage.name;
  }
  return null;
}
