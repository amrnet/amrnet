/**
 * Read a Shigella or EIEC lineage off a genome's LIN code.
 *
 * Enterobase's Pathovar is what tells EIEC from plain E. coli, and no
 * documented endpoint serves it. The LIN code does reach the API, and the
 * curated lookup table in client/src/data maps LIN code prefixes to Shigella
 * species and to EIEC — which is the mapping Enterobase themselves proposed
 * when asked about this.
 *
 * The table is read from the client's copy because that is where it is
 * maintained: scripts/build-shige-lincode-lookup.mjs builds the dashboard's
 * JSON from the same TSV, so a single source stays single.
 *
 * Matching is the same rule the dashboard uses (client/src/util/shigeLincode.js):
 * truncate the genome's 13-segment LIN code to `level` segments and compare it
 * to `prefix`, longest prefix first so the most specific entry wins.
 *
 * Measured over the December 2026 download: of 479,752 E. coli strains,
 * 34,518 match an entry and 8,458 are EIEC, of which 8,440 are not already in
 * shige by species. Those 8,440 are what this makes reachable.
 */

import fs from 'node:fs';
import path from 'node:path';

/** The curated table, maintained alongside the dashboard that also reads it. */
export const LINEAGE_TABLE = path.join(process.cwd(), 'client', 'src', 'data', 'lincode_shigella_lineages.tsv');

/** How the table spells EIEC in its species column. */
export const EIEC_SPECIES = 'EIEC (Escherichia coli)';

/**
 * Build a prefix index from the lookup table.
 *
 * @param {string} text The TSV.
 * @returns {{byLength: Map<number, Map<string, object>>, lengths: number[]}} Index, longest first.
 */
export function indexLineages(text) {
  const lines = text.split('\n').filter(line => line.trim() !== '');
  const header = lines[0].split('\t').map(name => name.trim());
  const at = name => header.indexOf(name);

  const prefixAt = at('prefix');
  const speciesAt = at('species');
  // The December table splits the label in two; older ones carry one column.
  const numericAt = at('lineage_label_numeric');
  const textAt = at('lineage_label_text');
  const singleAt = at('lineage_label');

  if (prefixAt === -1 || speciesAt === -1) {
    throw new Error('indexLineages: the table needs at least a species and a prefix column');
  }

  const byLength = new Map();
  for (const line of lines.slice(1)) {
    const fields = line.split('\t');
    const prefix = (fields[prefixAt] ?? '').trim();
    if (prefix === '') continue;

    const segments = prefix.split('-').length;
    if (!byLength.has(segments)) byLength.set(segments, new Map());

    // A prefix can carry several alias labels; the first is kept, and ties
    // are broken by the table's own order so a reordered table changes
    // nothing. The species is what membership turns on, and no prefix in the
    // table claims two species.
    if (byLength.get(segments).has(prefix)) continue;

    const numeric = numericAt === -1 ? '' : (fields[numericAt] ?? '').trim();
    const named = textAt === -1 ? '' : (fields[textAt] ?? '').trim();
    const single = singleAt === -1 ? '' : (fields[singleAt] ?? '').trim();

    byLength.get(segments).set(prefix, {
      species: (fields[speciesAt] ?? '').trim(),
      label: numeric || single || named,
      alias: named,
    });
  }

  return { byLength, lengths: [...byLength.keys()].sort((a, b) => b - a) };
}

/** Read and index the table once. */
let cached = null;
export function lineageIndex({ file = LINEAGE_TABLE, reload = false } = {}) {
  if (cached && !reload) return cached;
  if (!fs.existsSync(file)) return null;
  cached = indexLineages(fs.readFileSync(file, 'utf8'));
  return cached;
}

/**
 * The lineage a LIN code falls in, or null.
 *
 * @param {string} linCode A 13-segment LIN code, e.g. '0-3-0-0-0-0-0-1-0-0-0-0-0'.
 * @param {object} [index] A prefix index; read from disk when omitted.
 * @returns {{species: string, label: string, alias: string}|null} The entry, most specific first.
 */
export function lineageOf(linCode, index = lineageIndex()) {
  if (!index || typeof linCode !== 'string' || linCode.trim() === '') return null;
  const segments = linCode.trim().split('-');

  for (const length of index.lengths) {
    if (segments.length < length) continue;
    const found = index.byLength.get(length).get(segments.slice(0, length).join('-'));
    if (found) return found;
  }
  return null;
}

/** Whether a LIN code places a genome in EIEC. */
export function isEiecLincode(linCode, index = lineageIndex()) {
  return lineageOf(linCode, index)?.species === EIEC_SPECIES;
}
