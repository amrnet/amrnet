/**
 * Invasive non-typhoidal Salmonella lineages, keyed on HC150.
 *
 * Only used for the `sentericaints` collection, which is built by taking
 * S. Typhimurium and S. Enteritidis out of the Enterobase Salmonella database
 * and filtering on HC150.
 *
 * Sources: Feasey et al. 2016 (Enteritidis), van Puyvelde et al. 2023
 * (Typhimurium), as recorded on the "Data ingestion - Enterobase" Miro board.
 */

export const HC150_LINEAGES = {
  305: 'iTYM ST19-L1',
  1547: 'iTYM ST19-L3',
  48: 'iTYM ST19-L4',
  9882: 'iTYM ST313-L1',
  728: 'iTYM ST313-L2',
  12675: 'iENT CEAC',
  2452: 'iENT WAC',
};

/**
 * Look up the lineage for an HC150 cluster.
 *
 * @param {string|number} hc150 HC150 value from the row.
 * @returns {string|null} Lineage name, or null when the cluster is not one of
 *   the seven invasive lineages.
 */
export function lineageForHc150(hc150) {
  if (hc150 == null || hc150 === '') return null;
  const key = Number(String(hc150).trim());
  if (!Number.isFinite(key)) return null;
  return HC150_LINEAGES[key] ?? null;
}
