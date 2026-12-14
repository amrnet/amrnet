/**
 * Reading the Pathovar out of an Enterobase strain export.
 *
 * Run with: yarn test
 *
 * The values here are real ones, read off the Phylotypes panel of the
 * Escherichia/Shigella database.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import {
  IDENTITY_COLUMNS,
  NOT_DETERMINED,
  PATHOVAR_COLUMNS,
  attachPathovar,
  columnIndex,
  delimiterOf,
  readPathovarExport,
  splitLine,
} from './pathovar.js';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'pathovar-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true }));

const write = (name, text) => {
  const file = path.join(scratch, name);
  fs.writeFileSync(file, text);
  return file;
};

const TSV = [
  'Uberstrain\tName\tPathovar\tStx1\teae',
  'ESC_AA0001AA\tTA252\tE. coli - STEC\t+\t-',
  'ESC_AA0002AA\tTA253\tE. coli - STEC/EHEC\t+\t+',
  'ESC_AA0003AA\tTA254\tShigella flexneri\t-\t-',
  'ESC_AA0004AA\tTA255\t-\t-\t-',
  'ESC_AA0005AA\tTA256\t\t-\t-',
].join('\n');

describe('splitting a line', () => {
  it('splits on tabs', () => {
    assert.deepEqual(splitLine('a\tb\tc', '\t'), ['a', 'b', 'c']);
  });

  it('keeps a comma inside a quoted field', () => {
    // Splitting this naively would shift every column after it.
    assert.deepEqual(splitLine('a,"b, still b",c', ','), ['a', 'b, still b', 'c']);
  });

  it('reads a doubled quote as one quote', () => {
    assert.deepEqual(splitLine('a,"say ""hi""",c', ','), ['a', 'say "hi"', 'c']);
  });

  it('keeps empty fields, so the columns still line up', () => {
    assert.deepEqual(splitLine('a\t\tc', '\t'), ['a', '', 'c']);
  });
});

describe('finding the columns', () => {
  it('prefers a tab when the header has one', () => {
    assert.equal(delimiterOf('a\tb,c'), '\t');
    assert.equal(delimiterOf('a,b,c'), ',');
  });

  it('finds a column whatever its case', () => {
    assert.equal(columnIndex(['Uberstrain', 'Pathovar'], PATHOVAR_COLUMNS), 1);
    assert.equal(columnIndex(['uberstrain', 'pathovar'], PATHOVAR_COLUMNS), 1);
  });

  it('takes the internal name too', () => {
    assert.equal(columnIndex(['Barcode', 'BFPathovar'], PATHOVAR_COLUMNS), 1);
  });

  it('answers -1 when there is none', () => {
    assert.equal(columnIndex(['Name', 'Country'], PATHOVAR_COLUMNS), -1);
  });

  it('prefers Uberstrain over the other identities', () => {
    assert.equal(columnIndex(['Strain_barcode', 'Uberstrain'], IDENTITY_COLUMNS), 1);
  });
});

describe('reading an export', () => {
  it('keys the pathovar by strain', async () => {
    const { pathovars } = await readPathovarExport(write('a.tsv', TSV));
    assert.equal(pathovars.get('ESC_AA0001AA'), 'E. coli - STEC');
    assert.equal(pathovars.get('ESC_AA0002AA'), 'E. coli - STEC/EHEC');
    assert.equal(pathovars.get('ESC_AA0003AA'), 'Shigella flexneri');
  });

  it("keeps '-', which is an answer, not a gap", () => {
    // Enterobase looked and found no pathotype. An empty cell means it never
    // looked, and those are left out.
    return readPathovarExport(write('b.tsv', TSV)).then(({ pathovars, rows, blank }) => {
      assert.equal(pathovars.get('ESC_AA0004AA'), '-');
      assert.equal(pathovars.has('ESC_AA0005AA'), false);
      assert.equal(rows, 5);
      assert.equal(blank, 1);
    });
  });

  it('reads a comma-separated export too', async () => {
    const csv = ['Uberstrain,Pathovar', 'ESC_AA0001AA,"E. coli - STEC"'].join('\n');
    const { pathovars } = await readPathovarExport(write('c.csv', csv));
    assert.equal(pathovars.get('ESC_AA0001AA'), 'E. coli - STEC');
  });

  it('says what is missing when the Phylotypes panel was not showing', async () => {
    const without = ['Uberstrain\tName\tCountry', 'ESC_AA0001AA\tTA252\tUK'].join('\n');
    await assert.rejects(() => readPathovarExport(write('d.tsv', without)), /no Pathovar column/);
  });

  it('refuses an export with no identity', async () => {
    const without = ['Name\tPathovar', 'TA252\tE. coli - STEC'].join('\n');
    await assert.rejects(() => readPathovarExport(write('e.tsv', without)), /no identity column/);
  });
});

describe('attaching it to the download', () => {
  it('matches on the strain barcode', () => {
    const strains = [{ strain_barcode: 'ESC_AA0001AA' }];
    assert.equal(attachPathovar(strains, new Map([['ESC_AA0001AA', 'E. coli - STEC']])), 1);
    assert.equal(strains[0].pathovar, 'E. coli - STEC');
  });

  it('falls back to the uberstrain, for a merged strain', () => {
    const strains = [{ strain_barcode: 'ESC_AA9999AA', uberstrain: 'ESC_AA0001AA' }];
    assert.equal(attachPathovar(strains, new Map([['ESC_AA0001AA', 'Shigella sonnei']])), 1);
    assert.equal(strains[0].pathovar, 'Shigella sonnei');
  });

  it('leaves a strain the export did not cover alone', () => {
    const strains = [{ strain_barcode: 'ESC_ZZ0000ZZ' }];
    assert.equal(attachPathovar(strains, new Map([['ESC_AA0001AA', 'E. coli - STEC']])), 0);
    assert.equal('pathovar' in strains[0], false);
  });
});

describe('a real Enterobase export', () => {
  // The header a "Data > Save to Local File" of the Escherichia/Shigella
  // database produces with the Phylotypes panel showing: 46 columns, with
  // Pathovar at index 38. Kept verbatim because the awkward parts are real —
  // 'Data Source(...)' carries semicolons and brackets inside one column
  // name, and the marker column called 'ST' is the heat-stable toxin, not
  // the MLST sequence type.
  const HEADER = [
    'Uberstrain',
    'Name',
    'Data Source(Accession No.;Sequencing Platform;Sequencing Library;Insert Size;Experiment;Status)',
    'Source Niche',
    'Source Type',
    'Source Details',
    'Collection Year',
    'Collection Month',
    'Collection Day',
    'Collection Time',
    'Continent',
    'Country',
    'Region',
    'District',
    'City',
    'Post Code',
    'Latitude',
    'Longitude',
    'Lab Contact',
    'Species',
    'Serological Group',
    'Serotype',
    'EcoR Cluster',
    'Path/Nonpath',
    'Simple Patho',
    'Simple Disease',
    'Comment',
    'Bio Project ID',
    'Project ID',
    'Disease',
    'Sample ID',
    'Secondary Sample ID',
    'Date Entered',
    'Release Date',
    'Barcode',
    'Clermont Type (ClermonTyping)',
    'Clermont Type (EzClermont)',
    'fimH (fimTyper)',
    'Pathovar',
    'Stx1',
    'Stx2',
    'ipaH',
    'pInv',
    'ST',
    'LT',
    'eae',
  ];

  const row = (barcode, species, pathovar) => {
    const fields = new Array(HEADER.length).fill('');
    fields[0] = barcode;
    fields[19] = species;
    fields[34] = barcode;
    fields[38] = pathovar;
    return fields.join('\t');
  };

  const EXPORT = [
    HEADER.join('\t'),
    row('ESC_EC7566AA', 'Shigella flexneri', 'ND'),
    row('ESC_EC7560AA', 'Escherichia coli', '-'),
    row('ESC_EC7555AA', 'Escherichia coli', 'E. coli - STEC'),
    row('ESC_EC7550AA', 'Shigella sonnei', 'Shigella sonnei'),
  ].join('\n');

  it('has 46 columns with Pathovar at 38', () => {
    assert.equal(HEADER.length, 46);
    assert.equal(columnIndex(HEADER, PATHOVAR_COLUMNS), 38);
  });

  it('is not confused by a column name full of punctuation', () => {
    // 'Data Source(...)' holds semicolons and brackets but no tab.
    assert.equal(splitLine(HEADER.join('\t'), '\t').length, 46);
  });

  it('reads the typed strains', async () => {
    const { pathovars } = await readPathovarExport(write('real.tsv', EXPORT));
    assert.equal(pathovars.get('ESC_EC7555AA'), 'E. coli - STEC');
    assert.equal(pathovars.get('ESC_EC7550AA'), 'Shigella sonnei');
    assert.equal(pathovars.get('ESC_EC7560AA'), '-');
  });

  it('leaves ND out, so an untyped strain is not read as a negative', async () => {
    // A third of the most recently released genomes are ND. Stored, they
    // would look like Enterobase having looked and found nothing.
    const { pathovars, undetermined, rows } = await readPathovarExport(write('real2.tsv', EXPORT));
    assert.equal(pathovars.has('ESC_EC7566AA'), false);
    assert.equal(undetermined, 1);
    assert.equal(rows, 4);
    assert.equal(NOT_DETERMINED, 'ND');
  });

  it('still lets species alone place an ND Shigella', () => {
    // isShigella reads the species as well as the pathovar, so a strain
    // Enterobase has not typed is still Shigella when its species says so.
    const strains = [{ strain_barcode: 'ESC_EC7566AA', species: 'Shigella flexneri' }];
    assert.equal(attachPathovar(strains, new Map()), 0);
    assert.equal('pathovar' in strains[0], false);
  });
});
