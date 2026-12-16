/**
 * Read Enterobase's O and H antigen predictions.
 *
 * `client/src/components/Dashboard/filters.js` builds the O prevalence and
 * H prevalence map views from two columns, `O Antigen` and `H Antigen`.
 * Nothing in the download produced either, so both views read empty for
 * ecoli, decoli and shige.
 *
 * Like the Pathovar, these are not served by the API: all 19 routes the
 * Swagger spec lists are strain, assembly, scheme, AMR and ST data. The
 * predictions exist only in the Serotype Prediction panel of the web
 * interface, so they come from a harvest of it, written one strain per line:
 *
 *     AA1601AA<TAB>O56<TAB>H6
 *
 * The barcode is stored without its `ESC_` prefix, which is the same for
 * every row in the E. coli database and would be 1.9 MB of repetition.
 */

import fs from 'node:fs';
import readline from 'node:readline';

/** The prefix every E. coli strain barcode carries, stripped in the file. */
export const BARCODE_PREFIX = 'ESC_';

/** Where the O antigen is written, as filters.js reads it. */
export const O_ANTIGEN = 'O Antigen';

/** Where the H antigen is written, as filters.js reads it. */
export const H_ANTIGEN = 'H Antigen';

/**
 * Read a harvested antigen file into a map.
 *
 * @param {string} file The file.
 * @returns {Promise<Map<string, {O: string, H: string}>|null>} Barcode to
 *   antigens, or null when the file is absent.
 */
export async function readSeropedFile(file) {
  if (!fs.existsSync(file)) return null;

  const out = new Map();
  const lines = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) {
    if (line === '') continue;
    const [barcode, o = '', h = ''] = line.split('\t');
    if (!barcode) continue;
    out.set(`${BARCODE_PREFIX}${barcode}`, { O: o.trim(), H: h.trim() });
  }
  return out;
}

/**
 * Write each strain's antigens onto it.
 *
 * Written to one `seroped` property rather than spread across the strain:
 * strainRow rebuilds the row from a fixed set of columns, so anything spread
 * onto the raw strain is dropped before harmonise sees it.
 *
 * @param {object[]} strains Rows to modify.
 * @param {Map<string, object>} antigens The map from readSeropedFile.
 * @returns {number} How many strains were given an antigen.
 */
export function attachSeroped(strains, antigens) {
  let attached = 0;
  for (const strain of strains) {
    const barcode = strain?.strain_barcode ?? strain?._barcode;
    const found = typeof barcode === 'string' ? antigens.get(barcode.trim()) : null;
    if (!found) continue;
    strain.seroped = found;
    attached += 1;
  }
  return attached;
}
