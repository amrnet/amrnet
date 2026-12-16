/**
 * Read the Pathovar out of an Enterobase strain export.
 *
 * Pathovar is how the E. coli database is split into the ecoli, decoli and
 * shige collections, and no documented API endpoint serves it: Enterobase
 * computes it in its phylotypes pipeline and shows it in the Experimental
 * Data panel of the web interface. Their terms let an academic user export
 * the public results, and the export carries the strain identity and the
 * Pathovar in the same row, so the join comes already made.
 *
 * This reads such an export and keys the Pathovar by strain barcode, so that
 * the download stage can attach it exactly as it attaches HierCC.
 *
 * The values look like 'E. coli - STEC', 'E. coli - STEC/EHEC',
 * 'Shigella flexneri' or '-', which is what the catalogue stage already
 * reads: pathotypesOf looks for the abbreviations inside the string, and
 * isShigella looks for 'shigella'.
 */

import fs from 'node:fs';

import { readJsonl } from './artifact.js';

/** What the identity column may be called, best first. */
export const IDENTITY_COLUMNS = ['Uberstrain', 'Strain_barcode', 'Barcode', 'strain_barcode', 'uberstrain'];

/** What the Pathovar column may be called. `BFPathovar` is its internal name. */
export const PATHOVAR_COLUMNS = ['Pathovar', 'BFPathovar', 'pathovar'];

/**
 * Enterobase's way of saying a strain has not been typed yet.
 *
 * Not the same as '-', which says it was typed and carries no pathotype.
 * Kept out of the map so an untyped strain looks untyped rather than
 * negative: a third of the most recently released genomes are ND.
 */
export const NOT_DETERMINED = 'ND';

/**
 * Split one delimited line, honouring double quotes.
 *
 * A TSV from this export should need no quoting, but a CSV will quote any
 * value holding a comma, and silently splitting those would shift every
 * column after it.
 *
 * @param {string} line One line.
 * @param {string} delimiter Field separator.
 * @returns {string[]} The fields.
 */
export function splitLine(line, delimiter) {
  const fields = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"') {
        // A doubled quote inside a quoted field is one literal quote.
        if (line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      fields.push(field);
      field = '';
    } else {
      field += char;
    }
  }
  fields.push(field);
  return fields.map(value => value.trim());
}

/**
 * Guess the separator from the header line.
 *
 * Tabs win when present: a Pathovar value contains no tab, but the header of
 * a tab-separated export can still contain a comma in a column label.
 *
 * @param {string} header The first line.
 * @returns {string} The delimiter.
 */
export function delimiterOf(header) {
  return header.includes('\t') ? '\t' : ',';
}

/**
 * Find a column by name, case-insensitively.
 *
 * @param {string[]} header Header fields.
 * @param {string[]} candidates Names to look for, best first.
 * @returns {number} Index, or -1.
 */
export function columnIndex(header, candidates) {
  const lower = header.map(name => name.trim().toLowerCase());
  for (const candidate of candidates) {
    const found = lower.indexOf(candidate.toLowerCase());
    if (found !== -1) return found;
  }
  return -1;
}

/**
 * Read an export into a map of barcode to Pathovar.
 *
 * Streamed, because an export of a whole database is far past the length a
 * JavaScript string can hold.
 *
 * @param {string} file Path to the export.
 * @param {object} [options] Options.
 * @param {Function} [options.onProgress] Called with a message.
 * @returns {Promise<{pathovars: Map<string,string>, rows: number, blank: number, undetermined: number}>} The map and what it came from.
 */
export async function readPathovarExport(file, { onProgress = () => {} } = {}) {
  if (!fs.existsSync(file)) throw new Error(`readPathovarExport: no such file ${file}`);

  const pathovars = new Map();
  let header = null;
  let delimiter = '\t';
  let identityAt = -1;
  let pathovarAt = -1;
  let rows = 0;
  let blank = 0;
  let undetermined = 0;

  for await (const line of linesOf(file)) {
    if (header === null) {
      delimiter = delimiterOf(line);
      header = splitLine(line, delimiter);
      identityAt = columnIndex(header, IDENTITY_COLUMNS);
      pathovarAt = columnIndex(header, PATHOVAR_COLUMNS);

      if (identityAt === -1) {
        throw new Error(`readPathovarExport: no identity column; looked for ${IDENTITY_COLUMNS.join(', ')}`);
      }
      if (pathovarAt === -1) {
        throw new Error(
          `readPathovarExport: no Pathovar column; looked for ${PATHOVAR_COLUMNS.join(', ')}. ` +
            'Add the Phylotypes panel to the table before exporting.',
        );
      }
      onProgress(`identity '${header[identityAt]}', pathovar '${header[pathovarAt]}', ${header.length} columns`);
      continue;
    }

    const fields = splitLine(line, delimiter);
    const barcode = (fields[identityAt] ?? '').trim();
    if (barcode === '') continue;

    rows += 1;
    const pathovar = (fields[pathovarAt] ?? '').trim();
    // '-' is Enterobase saying it looked and found no pathotype, which is an
    // answer worth keeping. An empty cell, or 'ND', is it saying it has not
    // looked, and those are left out so the strain stays untyped rather than
    // carrying a value that reads as a negative result.
    if (pathovar === '') blank += 1;
    else if (pathovar.toUpperCase() === NOT_DETERMINED) undetermined += 1;
    else pathovars.set(barcode, pathovar);
  }

  return { pathovars, rows, blank, undetermined };
}

/** Stream a text file line by line. */
async function* linesOf(file) {
  const readline = await import('node:readline');
  const stream = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of stream) {
    if (line.trim() !== '') yield line;
  }
}

/**
 * Attach the Pathovar to downloaded strains.
 *
 * Matched on the strain barcode, then the uberstrain: an export's Uberstrain
 * column holds the barcode of the strain that represents the group, which is
 * the strain's own barcode for all but the merged ones.
 *
 * @param {object[]} strains Downloaded strains.
 * @param {Map<string,string>} pathovars Barcode to Pathovar.
 * @returns {number} How many strains were given one.
 */
export function attachPathovar(strains, pathovars) {
  let attached = 0;
  for (const strain of strains) {
    const barcode = strain?.strain_barcode ?? strain?._barcode;
    const found = pathovars.get(barcode) ?? pathovars.get(strain?.uberstrain);
    if (!found) continue;
    strain.pathovar = found;
    attached += 1;
  }
  return attached;
}

/** Read a pathovar.jsonl written beside the download. */
export async function readPathovarFile(file) {
  const pathovars = new Map();
  if (!fs.existsSync(file)) return null;
  for await (const entry of readJsonl(file)) {
    if (entry?.barcode && entry?.pathovar) pathovars.set(entry.barcode, entry.pathovar);
  }
  return pathovars;
}
