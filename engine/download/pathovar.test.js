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
