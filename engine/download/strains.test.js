/**
 * Reading a downloaded Enterobase strain.
 *
 * The fixtures are real straindata records, trimmed of fields nothing reads
 * but otherwise exactly as the API served them — including the three things
 * that differ from the strain export a curator uploads: the day-of-month in
 * `collection_date`, the negative `st_id`, and the string 'NA' for a missing
 * accession.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { collectionDate, speciesOf, stEntry, stOf, strainRow } from './strains.js';

/** A Salmonella strain, as straindata served it. */
const SALMONELLA = {
  assembly_barcode: 'SAL_EA1761AA_AS',
  assembly_status: 'Assembled',
  collection_date: 1,
  collection_month: 6,
  collection_year: 2015,
  continent: 'North America',
  country: 'United States',
  lab_contact: 'Centers for Disease Control and Prevention - PulseNet',
  n50: 412093,
  sample_accession: 'SAMN03863381',
  secondary_sample_accession: 'SRS1045120',
  serotype: 'Heidelberg',
  source_details: 'Age: 10-19; stool',
  source_niche: 'Human',
  source_type: 'Human',
  strain_barcode: 'SAL_AA7051AA',
  strain_name: 'PNUSAS000536',
  sts: [
    { scheme_name: 'rMLST', st_id: 1428, st_complex: '26.1', species: 'Salmonella enterica' },
    { scheme_name: 'cgMLST_v2', st_id: 12196 },
    { scheme_name: 'MLST_Achtman', st_id: 15, st_complex: '26', predicted_serotype: 'Heidelberg' },
    { scheme_name: 'wgMLST', st_id: 44943 },
    { scheme_name: 'cgMLST', st_id: 38044 },
  ],
  top_species: 'Salmonella enterica;100.0%',
  uberstrain: 'SAL_AA7051AA',
  version: 1,
  _barcode: 'SAL_AA7051AA',
};

/** An E. coli strain: its own extra fields, and no accession. */
const ECOLI = {
  assembly_status: 'Assembled',
  collection_date: null,
  collection_month: null,
  collection_year: null,
  country: 'Australia',
  ecor: null,
  path_nonpath: null,
  sample_accession: 'NA',
  secondary_sample_accession: 'NA',
  serological_group: null,
  serotype: null,
  simple_disease: 'None',
  source_niche: 'Wild Animal',
  species: 'Escherichia coli',
  strain_name: 'TA252',
  sts: [
    { scheme_name: 'rMLST', st_id: -87496 },
    { scheme_name: 'cgMLST', st_id: 99621 },
    { scheme_name: 'MLST_Achtman', st_id: 107, lineage: 'ST10 Cplx' },
    { scheme_name: 'wgMLST', st_id: 157657 },
  ],
  top_species: 'Escherichia coli / Shigella;100.0%',
  _barcode: 'ESC_AA0001AA',
};

describe('collectionDate', () => {
  it('composes a date out of the year, the month and the day', () => {
    // straindata's `collection_date` is the day of the month, 1 to 31 in all
    // 9,642 downloaded strains that carry one — not a date.
    assert.equal(collectionDate(SALMONELLA), '2015-06-01');
  });

  it('pads the month and the day', () => {
    assert.equal(collectionDate({ collection_year: 2015, collection_month: 6, collection_date: 9 }), '2015-06-09');
  });

  it('stops at whatever precision the strain has', () => {
    assert.equal(collectionDate({ collection_year: 2015, collection_month: 6, collection_date: null }), '2015-06');
    assert.equal(collectionDate({ collection_year: 2015, collection_month: null }), '2015');
    assert.equal(collectionDate({ collection_year: null, collection_month: 6, collection_date: 9 }), '');
    assert.equal(collectionDate({}), '');
  });

  it('refuses a month or a day outside the calendar instead of composing nonsense', () => {
    assert.equal(collectionDate({ collection_year: 2015, collection_month: 13, collection_date: 9 }), '2015');
    assert.equal(collectionDate({ collection_year: 2015, collection_month: 6, collection_date: 32 }), '2015-06');
    assert.equal(collectionDate({ collection_year: 2015, collection_month: 0 }), '2015');
  });
});

describe('stOf', () => {
  it('reads the seven-locus ST off the MLST_Achtman entry', () => {
    assert.equal(stOf(SALMONELLA, 'MLST_Achtman'), '15');
    assert.equal(stOf(ECOLI, 'MLST_Achtman'), '107');
  });

  it('reads the other schemes by name', () => {
    assert.equal(stOf(SALMONELLA, 'cgMLST_v2'), '12196');
    assert.equal(stOf(SALMONELLA, 'wgMLST'), '44943');
  });

  it('gives nothing for a negative id, which is Enterobase saying it has no ST', () => {
    // 0.33% of downloaded strains. Passed through it would read as 'ST-87496'
    // — wrong, and a convincing imitation of the old hyphenated prefix.
    assert.equal(stOf(ECOLI, 'rMLST'), '');
  });

  it('gives nothing for a scheme the strain was not typed under', () => {
    assert.equal(stOf(ECOLI, 'cgMLST_v2'), '');
    assert.equal(stOf({}, 'MLST_Achtman'), '');
  });

  it('finds the whole entry, not only the id', () => {
    assert.equal(stEntry(SALMONELLA, 'MLST_Achtman').st_complex, '26');
    assert.equal(stEntry(SALMONELLA, 'nonesuch'), null);
  });
});

describe('speciesOf', () => {
  it('prefers the plain species where the strain has one', () => {
    assert.equal(speciesOf(ECOLI), 'Escherichia coli');
  });

  it('drops the identification confidence off top_species', () => {
    assert.equal(speciesOf(SALMONELLA), 'Salmonella enterica');
  });

  it('is empty rather than a guess with neither', () => {
    assert.equal(speciesOf({}), '');
  });
});

describe('strainRow', () => {
  it('gives the columns the rules read, under the names the column map uses', () => {
    const row = strainRow(SALMONELLA);
    assert.equal(row.Sample_accessions, 'SAMN03863381');
    assert.equal(row.Country, 'United States');
    assert.equal(row.Collection_date, '2015-06-01');
    assert.equal(row.MLST_Achtman, '15');
    assert.equal(row['SISTR1 Serovar'], 'Heidelberg');
    assert.equal(row['Lab Contact'], 'Centers for Disease Control and Prevention - PulseNet');
    assert.equal(row.Name, 'PNUSAS000536');
  });

  it('reads the string NA as no accession at all', () => {
    // straindata writes a missing accession three ways: null, '' and 'NA'.
    const row = strainRow(ECOLI);
    assert.equal(row.Sample_accessions, '');
    assert.equal(row.Secondary_sample_accessions, '');
  });

  it('leaves a real accession alone', () => {
    assert.equal(strainRow({ sample_accession: 'SAMN03863381' }).Sample_accessions, 'SAMN03863381');
  });

  it('keeps the barcodes, which identify a strain where no accession does', () => {
    const row = strainRow(SALMONELLA);
    assert.equal(row.Uberstrain, 'SAL_AA7051AA');
    assert.equal(row.Strain_barcode, 'SAL_AA7051AA');
    assert.equal(row.Assembly_barcode, 'SAL_EA1761AA_AS');
  });

  it("falls back to the downloader's own barcode stamp", () => {
    assert.equal(strainRow(ECOLI).Strain_barcode, 'ESC_AA0001AA');
  });

  it('keeps every typing scheme the strain carries', () => {
    const row = strainRow(SALMONELLA);
    assert.equal(row.rMLST, '1428');
    assert.equal(row.cgMLST, '38044');
    assert.equal(row.cgMLST_v2, '12196');
    assert.equal(row.wgMLST, '44943');
    assert.equal(row.ST_Complex, '26');
  });

  it("keeps the MLST entry's lineage where there is one", () => {
    assert.equal(strainRow(ECOLI).Lineage, 'ST10 Cplx');
    assert.equal(strainRow(SALMONELLA).Lineage, '');
  });

  it('keeps the date parts as well as the composed date', () => {
    const row = strainRow(SALMONELLA);
    assert.equal(row.Collection_year, '2015');
    assert.equal(row.Collection_month, '6');
    assert.equal(row.Collection_day, '1');
  });

  it("keeps E. coli's own fields, the nearest thing straindata has to a Pathovar", () => {
    const row = strainRow(ECOLI);
    assert.equal(row.Simple_disease, 'None');
    assert.equal(row.Path_nonpath, '');
    assert.equal(row.Serological_group, '');
    assert.equal(row.ECOR, '');
  });

  it('leaves them out entirely for a strain that has no such field', () => {
    const row = strainRow(SALMONELLA);
    assert.ok(!('Simple_disease' in row));
    assert.ok(!('ECOR' in row));
  });

  it('writes no Pathovar, because straindata has none to give', () => {
    // It is how the E. coli database is split into ecoli, decoli and shige,
    // so a wrong guess here would file genomes under the wrong collection.
    assert.ok(!('Pathovar' in strainRow(ECOLI)));
  });

  it('reads the clustering hiercc.js fetched, under the d names', () => {
    // normaliseHcColumns is the one place that turns d2850 into HC2850, so
    // the d names survive this far on purpose.
    const row = strainRow({
      ...SALMONELLA,
      hierCC: { levels: { d400: '536', d2850: '2' }, linCode: '0-0-0-1' },
    });
    assert.equal(row.d2850, '2');
    assert.equal(row.d400, '536');
    assert.ok(!('HC2850' in row));
  });

  it('reads the LINcode out of the same payload', () => {
    const row = strainRow({ ...SALMONELLA, hierCC: { levels: {}, linCode: '0-0-0-1' } });
    assert.equal(row.LINcode, '0-0-0-1');
  });

  it('has no clustering columns for a strain nothing was fetched for', () => {
    // The two stages stay independent: a strain with no clustering reads
    // exactly as it did before there was any.
    const row = strainRow(SALMONELLA);
    assert.ok(!('d2850' in row));
    assert.ok(!('LINcode' in row));
  });

  it('survives a strain with nothing in it', () => {
    const row = strainRow({});
    assert.equal(row.Sample_accessions, '');
    assert.equal(row.Collection_date, '');
    assert.equal(row.MLST_Achtman, '');
  });
});
