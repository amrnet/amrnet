/**
 * Tests for the harmonisation transform.
 *
 * Run with: yarn test
 *
 * The invalid values exercised here are the ones recorded on the "Data
 * ingestion - Enterobase" Miro board as actually present upstream, not
 * invented edge cases.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { amrnetId, harmonise } from './index.js';
import { MIN_STUDY_GENOMES, latestCollectionYear, normaliseSerovar, parseCollectionDate } from './rules.js';
import { CANONICAL, DASHBOARD_VIEW } from '../../shared/fieldNames.js';

/**
 * A row that passes every rule, for an Enterobase organism.
 *
 * The strain barcode is the identity, so unless a caller sets one it is
 * derived from the accession: a fixture that varies the accession means a
 * different strain, and sharing one barcode would quietly make them one.
 */
const goodRow = (overrides = {}) => {
  const row = {
    Sample_accessions: 'SAMN00000001',
    Country: 'United Kingdom',
    Collection_date: '2024-06-15',
    MLST_Achtman: '313',
    Serotype: 'Typhimurium',
    'Lab Contact': 'Example Lab',
    ...overrides,
  };
  if (!('Uberstrain' in overrides)) row.Uberstrain = `SAL_${row.Sample_accessions || 'unnamed'}`;
  return row;
};

const run = (rows, organism = 'senterica') => harmonise(rows, { organism, maxYear: 2026 });

describe('parseCollectionDate', () => {
  it('reads a slash-separated date the same as a hyphenated one', () => {
    // 1,020 kpneumo genomes were rejected for nothing but the separator.
    assert.deepEqual(parseCollectionDate('2015/06/12', 2026), { year: 2015, month: 6, day: 12 });
    assert.deepEqual(parseCollectionDate('2015/6/9', 2026), { year: 2015, month: 6, day: 9 });
    assert.deepEqual(parseCollectionDate('2015/06', 2026), { year: 2015, month: 6, day: null });
  });

  it('still refuses a year range', () => {
    // '2015/2016' means the year is uncertain. Accepting the slash must not
    // turn that into a confident 2015: the second part is four digits, so the
    // whole value fails and the genome keeps its exclusion.
    assert.deepEqual(parseCollectionDate('2015/2016', 2026), { year: null, month: null, day: null });
  });

  it('accepts a full date, a year-month and a bare year', () => {
    assert.deepEqual(parseCollectionDate('2024-06-15', 2026), { year: 2024, month: 6, day: 15 });
    assert.deepEqual(parseCollectionDate('2024-06', 2026), { year: 2024, month: 6, day: null });
    assert.deepEqual(parseCollectionDate('2024', 2026), { year: 2024, month: null, day: null });
  });

  it('rejects every invalid value recorded on the board', () => {
    for (const value of ['-2205', '0', '1', '235', '1200', '1545', '201906']) {
      assert.equal(parseCollectionDate(value, 2026).year, null, `expected ${value} to be rejected`);
    }
  });

  it('rejects blanks and future years', () => {
    assert.equal(parseCollectionDate('', 2026).year, null);
    assert.equal(parseCollectionDate(null, 2026).year, null);
    assert.equal(parseCollectionDate('2099', 2026).year, null);
  });

  it('accepts the current year and rejects the next one by default', () => {
    const thisYear = latestCollectionYear();
    assert.equal(thisYear, new Date().getUTCFullYear());
    assert.equal(parseCollectionDate(String(thisYear)).year, thisYear);
    assert.equal(parseCollectionDate(String(thisYear + 1)).year, null);
  });

  it('drops an impossible month but keeps the year', () => {
    assert.deepEqual(parseCollectionDate('2024-13', 2026), { year: 2024, month: null, day: null });
  });
});

describe('country rules', () => {
  it('keeps a row whose country maps onto the map', () => {
    const { report } = run([goodRow()]);
    assert.equal(report.included, 1);
    assert.equal(report.excluded, 0);
  });

  it('maps an alias to the canonical name the dashboard uses', () => {
    const { rows } = run([goodRow({ Country: 'USA' })]);
    assert.equal(rows[0].COUNTRY_ONLY, 'United States of America');
    assert.equal(rows[0]['dashboard view'], 'include');
  });

  it('excludes a blank country under country-blank', () => {
    const { report } = run([goodRow({ Country: '' })]);
    assert.equal(report.excluded, 1);
    assert.deepEqual(
      report.exclusions.map(e => e.id),
      ['country-blank'],
    );
  });

  it('excludes regions and former states, and says which rule caught them', () => {
    const rows = ['South america', 'Western Asia', 'Yugoslavia', 'India/Nepal', 'Middle East'].map(c =>
      goodRow({ Country: c, Sample_accessions: `SAM-${c}` }),
    );
    const { report } = run(rows);
    assert.equal(report.excluded, 5);
    assert.deepEqual(
      report.exclusions.map(e => e.id),
      ['country-not-a-country'],
    );
  });

  it('excludes a country with no feature on the map', () => {
    const { report } = run([goodRow({ Country: 'Atlantis' })]);
    assert.deepEqual(
      report.exclusions.map(e => e.id),
      ['country-unrecognised'],
    );
  });

  it('does not double-count a blank country against three country rules', () => {
    const { report } = run([goodRow({ Country: '' })]);
    assert.equal(report.exclusions.length, 1);
  });
});

describe('normaliseSerovar', () => {
  const COLS = { serovar: 'Serotype' };
  const limpo = valor => {
    const row = { Serotype: valor };
    normaliseSerovar(row, COLS);
    return row.Serotype;
  };

  it("drops Enterobase's (predicted) marker", () => {
    assert.equal(limpo('Enteritidis (predicted)'), 'Enteritidis');
    assert.equal(limpo('Typhimurium (predicted)'), 'Typhimurium');
  });

  it('ignores how the marker is capitalised', () => {
    // sentericaparatyphia carried both spellings, which split Paratyphi A
    // three ways: 1,138 plain, 653 '(Predicted)' and 256 '(predicted)'.
    assert.equal(limpo('Paratyphi A (Predicted)'), 'Paratyphi A');
    assert.equal(limpo('Paratyphi A (predicted)'), 'Paratyphi A');
  });

  it('keeps the parentheses that belong to an antigenic formula', () => {
    // I.(1),4,[5],12:i:- is monophasic Typhimurium: subspecies I, O antigens
    // with O1 variably present, phase 1 'i' and no phase 2. The (1) is part of
    // the serovar's name and only a trailing (predicted) is a marker.
    assert.equal(limpo('I.(1),4,[5],12:i:- (predicted)'), 'I.(1),4,[5],12:i:-');
    assert.equal(limpo('I.(1),4,[5],12:i:-'), 'I.(1),4,[5],12:i:-');
  });

  it('removes the marker when a second note follows it', () => {
    // The three rows an end-anchored match missed, out of 522,200. The first
    // records SISTR and NCBI disagreeing, which is worth keeping; only the
    // marker goes.
    assert.equal(limpo('Kentucky (Predicted) (NCBI prediction Infantis)'), 'Kentucky (NCBI prediction Infantis)');
    assert.equal(limpo('47:k:- (predicted) (Monophasic Dahomey)'), '47:k:- (Monophasic Dahomey)');
  });

  it('leaves no double space where the marker was', () => {
    assert.ok(!limpo('Kentucky (Predicted) (NCBI prediction Infantis)').includes('  '));
  });

  it('leaves an ordinary serovar untouched', () => {
    assert.equal(limpo('Infantis'), 'Infantis');
    assert.equal(limpo(''), '');
  });

  it('does nothing for an organism with no serovar column', () => {
    const row = { Serotype: 'Enteritidis (predicted)' };
    normaliseSerovar(row, { serovar: null });
    assert.equal(row.Serotype, 'Enteritidis (predicted)', 'must not touch a column it was not given');
  });

  it('writes back to whichever column of a fallback list held the value', () => {
    const row = { Primeiro: '', Segundo: 'Newport (predicted)' };
    normaliseSerovar(row, { serovar: ['Primeiro', 'Segundo'] });
    assert.equal(row.Segundo, 'Newport');
  });
});

describe('MLST and serovar rules', () => {
  it('excludes a blank or -ve MLST', () => {
    const { report } = run([
      goodRow({ MLST_Achtman: '', Sample_accessions: 'A' }),
      goodRow({ MLST_Achtman: '-ve', Sample_accessions: 'B' }),
    ]);
    assert.equal(report.excluded, 2);
    assert.equal(report.exclusions.find(e => e.id === 'mlst-blank').count, 2);
  });

  it('excludes the SISTR1 values the board lists as unusable', () => {
    const values = ['-ve', 'NA', 'ND', '-:-:-', 'IIIb 8:r:z', 'IIIb 38:r:z:[z57]'];
    const rows = values.map((v, i) => goodRow({ Serotype: v, Sample_accessions: `S${i}` }));
    const { report } = run(rows);
    assert.equal(report.exclusions.find(e => e.id === 'serovar-invalid').count, values.length);
  });

  it('excludes a serovar whose callers disagree', () => {
    // The one row of 522,200 Louise asked to exclude: SISTR read Kentucky,
    // NCBI read Infantis. The marker is stripped first, so the rule sees
    // 'Kentucky (NCBI prediction Infantis)'.
    const { report } = run([goodRow({ Serotype: 'Kentucky (Predicted) (NCBI prediction Infantis)' })]);
    assert.equal(report.exclusions.find(e => e.id === 'serovar-disagreement').count, 1);
  });

  it('keeps a serovar whose second note is not a disagreement', () => {
    // '47:k:- (Monophasic Dahomey)' names one serovar twice over, so the rule
    // must not read every second parenthesis as a conflict.
    const { report } = run([goodRow({ Serotype: '47:k:- (predicted) (Monophasic Dahomey)' })]);
    assert.ok(!report.exclusions.some(e => e.id === 'serovar-disagreement'));
    assert.equal(report.included, 1);
  });

  it('does not apply the serovar rule to a Pathogenwatch organism', () => {
    const { report } = harmonise([pathogenwatchRow()], { organism: 'kpneumo', maxYear: 2026 });
    assert.equal(report.included, 1);
    assert.ok(!report.exclusions.some(e => e.id === 'serovar-invalid'));
  });
});

/**
 * A Pathogenwatch row, named as the real exports name their columns.
 *
 * @param {object} [overrides] Fields to change.
 * @returns {object} The row.
 */
function pathogenwatchRow(overrides = {}) {
  return {
    'Genome ID': 'wmKZp3S3biZS9BKEWXquV2',
    'Sample accession': 'SAMN23798746',
    'Secondary sample accession': 'PW1',
    Country: 'Kenya',
    Date: '2024',
    ST: '11',
    'Genome Name': 'SAMN00000001',
    ...overrides,
  };
}

describe('the country column Pathogenwatch actually fills', () => {
  // metadata.csv records a country in one of two columns and never both: of
  // 86,898 S. pneumoniae rows, 51,294 carry only `Country Code` and 33,753
  // only `Country`. Reading one of them would lose two rows in five.

  const run = row => harmonise([row], { organism: 'kpneumo', maxYear: 2026 });

  it('takes the country from Country when that is the one filled', () => {
    const { rows, report } = run(pathogenwatchRow({ Country: 'Kenya', 'Country Code': '' }));
    assert.equal(report.included, 1);
    assert.equal(rows[0].COUNTRY_ONLY, 'Kenya');
  });

  it('expands an ISO code when Country Code is the one filled', () => {
    const { rows, report } = run(pathogenwatchRow({ Country: '', 'Country Code': 'KE' }));
    assert.equal(report.included, 1, 'a two-letter code must not be read as an unrecognised country');
    assert.equal(rows[0].COUNTRY_ONLY, 'Kenya');
  });

  it('canonicalises the spellings the code expansion produces', () => {
    // Intl returns "Congo - Kinshasa" and "Trinidad & Tobago", neither of
    // which is what the map's country list calls them.
    for (const [code, expected] of [
      ['CD', 'Dem. Rep. Congo'],
      ['CG', 'Congo'],
      ['HK', 'Hong Kong'],
      ['PS', 'Palestine'],
      ['TT', 'Trinidad and Tobago'],
      ['US', 'United States of America'],
    ]) {
      const { rows, report } = run(pathogenwatchRow({ Country: '', 'Country Code': code }));
      assert.equal(report.included, 1, code);
      assert.equal(rows[0].COUNTRY_ONLY, expected, code);
    }
  });

  it('excludes a row with neither column filled', () => {
    const { report } = run(pathogenwatchRow({ Country: '', 'Country Code': '' }));
    assert.equal(report.included, 0);
    assert.ok(report.exclusions.some(e => e.id === 'country-blank'));
  });

  it('excludes a territory the map has no entry for, rather than guessing', () => {
    // Guadeloupe and Martinique are French overseas departments with no entry
    // in the country list. Folding them into France would move genomes on the
    // map on nobody's authority.
    const { report } = run(pathogenwatchRow({ Country: '', 'Country Code': 'GP' }));
    assert.equal(report.included, 0);
    assert.ok(report.exclusions.some(e => e.id === 'country-unrecognised'));
  });
});

describe('duplicates', () => {
  it('keeps the first occurrence and excludes the rest', () => {
    const { rows, report } = run([
      goodRow({ Sample_accessions: 'SAMN05172401' }),
      goodRow({ Sample_accessions: 'SAMN05172401' }),
      goodRow({ Sample_accessions: 'SAMN06309456' }),
    ]);
    assert.equal(report.included, 2);
    assert.equal(report.exclusions.find(e => e.id === 'duplicate-accession').count, 1);
    assert.deepEqual(
      rows.map(r => r.unique_sample),
      ['yes', 'no', 'yes'],
    );
  });

  it('does not treat repeated blank accessions as duplicates of each other', () => {
    const { report } = run([goodRow({ Sample_accessions: '' }), goodRow({ Sample_accessions: '' })]);
    assert.ok(!report.exclusions.some(e => e.id === 'duplicate-accession'));
  });
});

describe('reading a downloaded Enterobase strain', () => {
  /** A straindata record, as `download()` stores it. */
  const strain = (overrides = {}) => ({
    _barcode: 'SAL_AA7051AA',
    strain_barcode: 'SAL_AA7051AA',
    strain_name: 'PNUSAS000536',
    sample_accession: 'SAMN03863381',
    country: 'United States',
    collection_year: 2015,
    collection_month: 6,
    collection_date: 1,
    serotype: 'Heidelberg',
    lab_contact: 'Centers for Disease Control and Prevention - PulseNet',
    source_niche: 'Human',
    uberstrain: 'SAL_AA7051AA',
    top_species: 'Salmonella enterica;100.0%',
    sts: [{ scheme_name: 'MLST_Achtman', st_id: 15, st_complex: '26' }],
    ...overrides,
  });

  it('turns a straindata record into a publishable row', () => {
    // Before this, every Enterobase rule read a column the API never sends,
    // so none of them fired on a downloaded strain.
    const { rows } = run([strain()]);
    assert.equal(rows[0].COUNTRY_ONLY, 'United States of America');
    assert.equal(rows[0].DATE, 2015);
    assert.equal(rows[0].GENOTYPE, 'ST15');
    assert.equal(rows[0].NAME, 'PNUSAS000536');
    assert.equal(rows[0]['dashboard view'], 'include');
  });

  it('composes the date from the parts, not from the day alone', () => {
    // `collection_date` is 1 here, the first of the month. Read as a date it
    // is the year 1, which the date rule rejects.
    const { rows } = run([strain()]);
    assert.equal(rows[0].Collection_date, '2015-06-01');
    assert.equal(rows[0].DATE, 2015);
  });

  it('excludes a strain Enterobase has no ST for, rather than inventing one', () => {
    const { rows, report } = run([strain({ sts: [{ scheme_name: 'MLST_Achtman', st_id: -87496 }] })]);
    assert.equal(rows[0].GENOTYPE, '');
    assert.equal(rows[0]['dashboard view'], 'exclude');
    assert.ok(report.exclusions.some(e => e.id === 'mlst-blank'));
  });

  it('never turns a negative ST into something that looks like a genotype', () => {
    // 'ST-87496' would pass every rule and group genomes under a label that
    // reads like the old hyphenated prefix.
    const { rows } = run([strain({ sts: [{ scheme_name: 'MLST_Achtman', st_id: -87496 }] })]);
    assert.ok(!rows[0].GENOTYPE.startsWith('ST-'));
  });

  it('counts a strain with no accession as having none, not as a duplicate of the next', () => {
    const { rows } = run([
      strain({ sample_accession: 'NA', _barcode: 'A' }),
      strain({ sample_accession: null, _barcode: 'B' }),
    ]);
    for (const row of rows) assert.equal(row.Sample_accessions, '');
  });

  it('leaves a curator export alone, because it already speaks the map', () => {
    const { rows } = run([goodRow()]);
    assert.equal(rows[0].COUNTRY_ONLY, 'United Kingdom');
    assert.equal(rows[0].GENOTYPE, 'ST313');
  });

  it('turns the fetched clustering into the HC columns the catalogue cuts by', () => {
    // senterica is HC2850 = 2 and shige labels lineages by HC400. straindata
    // carries neither, so without hiercc.js the senterica collection came
    // out empty.
    const { rows } = run([strain({ hierCC: { levels: { d400: '536', d2850: '2' }, linCode: '0-0-0-1' } })]);
    assert.equal(rows[0].HC2850, '2');
    assert.equal(rows[0].HC400, '536');
    assert.equal(rows[0].LINcode, '0-0-0-1');
    assert.ok(!('d2850' in rows[0]));
  });

  it('keeps the whole strain readable, not only the mapped columns', () => {
    const { rows } = run([strain()]);
    assert.equal(rows[0].Uberstrain, 'SAL_AA7051AA');
    assert.equal(rows[0].ST_Complex, '26');
    assert.equal(rows[0].Species, 'Salmonella enterica');
    assert.equal(rows[0].Source_niche, 'Human');
  });
});

describe('the field the dashboard honours', () => {
  it('writes the field under the name every API query matches', () => {
    // Until 9 December 2026 this was `amrnet_dashboard_view`, which no query
    // names, so nothing the engine marked was ever read.
    const { rows } = run([goodRow()]);
    assert.ok('dashboard view' in rows[0]);
    assert.equal(CANONICAL.dashboardView, 'dashboard view');
  });

  it('writes the values in the case the exact-match queries use', () => {
    // routes/api/publicApi.js matches { 'dashboard view': 'include' } with no
    // regex, and MongoDB equality is case-sensitive: 'Include' matched
    // nothing, so a row that passed every rule stayed off the dashboard.
    const included = run([goodRow()]).rows[0];
    const excluded = run([goodRow({ Country: '' })]).rows[0];
    assert.equal(included['dashboard view'], 'include');
    assert.equal(excluded['dashboard view'], 'exclude');
    assert.equal(DASHBOARD_VIEW.include, 'include');
  });

  it('would be found by the query the public API actually sends', () => {
    const { rows } = run([goodRow(), goodRow({ Country: '', Sample_accessions: 'B' })]);
    const match = { 'dashboard view': 'include' };
    const found = rows.filter(row => Object.entries(match).every(([key, value]) => row[key] === value));
    assert.equal(found.length, 1);
  });

  it('no longer writes the old field at all', () => {
    assert.ok(!('amrnet_dashboard_view' in run([goodRow()]).rows[0]));
  });

  it('still says why a row was excluded', () => {
    const { rows } = run([goodRow({ Country: '' })]);
    assert.deepEqual(
      rows[0].amrnet_exclusions.map(f => f.id),
      ['country-blank'],
    );
  });
});

describe('the genotype the dashboard groups by', () => {
  // Checked against the nine published collections: see GENOTYPE_RULES in
  // columns.js for what each one holds and why the prefixes differ.

  it('gives S. Typhi the Genotyphi genotype, with no prefix', () => {
    // 'H58' is a value of this scheme, which is why it cannot be the ST.
    const { rows } = harmonise([{ ...pathogenwatchRow(), Genotype: '4.3.1.1.EA1' }], {
      organism: 'styphi',
      maxYear: 2026,
    });
    assert.equal(rows[0].GENOTYPE, '4.3.1.1.EA1');
  });

  it('gives the other eight the seven-locus ST', () => {
    assert.equal(harmonise([pathogenwatchRow()], { organism: 'kpneumo', maxYear: 2026 }).rows[0].GENOTYPE, 'ST11');
    assert.equal(run([goodRow({ MLST_Achtman: '313' })]).rows[0].GENOTYPE, 'ST313');
  });

  it('writes one ST the same way in every collection', () => {
    // senterica, ecoli and shige published ST-313 while decoli and kpneumo
    // published ST313, for the same figure. One form now, the one the
    // literature uses.
    const row = [goodRow({ MLST_Achtman: '313' })];
    for (const organism of ['senterica', 'sentericaints', 'ecoli', 'shige', 'decoli']) {
      assert.equal(run(row, organism).rows[0].GENOTYPE, 'ST313', organism);
    }
  });

  it('leaves the genotype blank rather than writing a bare prefix', () => {
    // 265 published documents across senterica, ecoli and shige are labelled
    // 'ST' or 'ST-' with no number after it.
    assert.equal(run([goodRow({ MLST_Achtman: '' })]).rows[0].GENOTYPE, '');
    assert.equal(run([goodRow({ MLST_Achtman: '-ve' })]).rows[0].GENOTYPE, '');
  });

  it('passes through the hash Pathogenwatch gives a profile it has no ST for', () => {
    // What the ST column and the report both say for a novel profile, and
    // what the published collections hold for 3.7% of S. aureus.
    const hash = '5018fd5bf6976533afa7efd9f4808a082e7a34f6';
    const { rows } = harmonise([pathogenwatchRow({ ST: hash })], { organism: 'saureus', maxYear: 2026 });
    assert.equal(rows[0].GENOTYPE, `ST${hash}`);
  });
});

describe('reading a downloaded Pathogenwatch genome', () => {
  // Stage 1 hands back what it downloaded: a details payload, a report and a
  // project. The columns the rules want are inside the report, so harmonise
  // reads them on the way in. This genome is SAMN23798746, trimmed.
  const downloaded = () => ({
    uuid: 'wmKZp3S3biZS9BKEWXquV2',
    project: 'Always-on',
    projectId: 1,
    details: {
      name: 'SAMN23798746',
      mlst: '392',
      species: 'Klebsiella pneumoniae',
      sampleAccession: 'SAMN23798746',
      qc: false,
    },
    report: {
      Metadata: {
        pairs: [
          ['Date', '2017-10'],
          ['Country', 'US'],
        ],
      },
      Typing: {
        subsections: [
          { title: 'MLST - Multilocus sequence typing', pairs: [['Sequence type', '392']] },
          {
            title: 'Capsule (K) and O serotype predictions',
            pairs: [
              ['K locus', 'KL27'],
              ['Confidence', 'Typeable'],
              ['O locus', 'OL4'],
              ['Confidence', 'Untypeable'],
            ],
          },
        ],
      },
      AMR: {
        subsections: [
          {
            title: 'Kleborate AMR',
            tables: [{ headers: ['Drug/Class', 'Resistance Determinants'], rows: [['Sulfonamides', 'sul2']] }],
          },
        ],
      },
      'Assembly QC & Stats': { pairs: [['QC', 'Failed']] },
      Organism: { pairs: [['Species name', 'Klebsiella pneumoniae']] },
    },
  });

  const run = rows => harmonise(rows, { organism: 'kpneumo', maxYear: 2026 });

  it('fills the dashboard fields from inside the report', () => {
    const { rows, report } = run([downloaded()]);
    assert.equal(rows[0].COUNTRY_ONLY, 'United States of America');
    assert.equal(rows[0].DATE, 2017);
    assert.equal(rows[0].year, 2017);
    assert.equal(rows[0].month, 10);
    assert.equal(rows[0].NAME, 'SAMN23798746');
    assert.equal(report.included, 1);
  });

  it('carries the analysis columns through to the row', () => {
    const { rows } = run([downloaded()]);
    assert.equal(rows[0].Sul_acquired, 'sul2');
    assert.equal(rows[0].K_locus, 'KL27');
    assert.equal(rows[0].O_locus_confidence, 'Untypeable');
    assert.equal(rows[0].ST, '392');
  });

  it('identifies it by the uuid it was downloaded under', () => {
    assert.equal(run([downloaded()]).rows[0].amrnet_id, amrnetId('kpneumo', 'wmKZp3S3biZS9BKEWXquV2'));
  });

  it('leaves the downloaded artifact exactly as it was', () => {
    // The whole reason the reading happens here and not in stage 1: a fix to
    // it must never cost another download.
    const input = [downloaded()];
    const snapshot = JSON.parse(JSON.stringify(input));
    run(input);
    assert.deepEqual(input, snapshot);
  });

  it('still takes an already-flat export row as it finds it', () => {
    // The CSV exports the pipeline used before the bulk endpoint broke.
    const { rows } = run([pathogenwatchRow()]);
    assert.equal(rows[0].ST, '11');
    assert.equal(rows[0].COUNTRY_ONLY, 'Kenya');
  });
});

describe('what a Pathogenwatch genome is identified by', () => {
  const run = rows => harmonise(rows, { organism: 'kpneumo', maxYear: 2026 });

  it('takes the id from the uuid, not from an accession', () => {
    const { rows } = run([pathogenwatchRow()]);
    assert.equal(rows[0].amrnet_id, amrnetId('kpneumo', 'wmKZp3S3biZS9BKEWXquV2'));
  });

  it('gives two genomes different ids even with no accession between them', () => {
    // This is the whole point of the change. Pathogenwatch's API serves no
    // secondary sample accession at all, and that is the column the id used
    // to come from, so all 88,280 published K. pneumoniae and S. aureus
    // genomes hashed the same empty string.
    const { rows } = run([
      pathogenwatchRow({ 'Genome ID': 'aaa', 'Sample accession': '', 'Secondary sample accession': '' }),
      pathogenwatchRow({ 'Genome ID': 'bbb', 'Sample accession': '', 'Secondary sample accession': '' }),
    ]);
    assert.notEqual(rows[0].amrnet_id, rows[1].amrnet_id);
  });

  it('still flags two uuids that are the same biological sample', () => {
    // The uuid is the identity, so these are two rows; the accession says
    // they are one sample, and the board asked for that to be flagged.
    const { rows, report } = run([
      pathogenwatchRow({ 'Genome ID': 'aaa', 'Sample accession': 'SAMN1' }),
      pathogenwatchRow({ 'Genome ID': 'bbb', 'Sample accession': 'SAMN1' }),
    ]);
    assert.deepEqual(
      rows.map(r => r.unique_sample),
      ['yes', 'no'],
    );
    assert.equal(report.exclusions.find(e => e.id === 'duplicate-accession').count, 1);
    assert.notEqual(rows[0].amrnet_id, rows[1].amrnet_id);
  });

  it('counts duplicates on whichever accession column is filled', () => {
    const { rows } = run([
      pathogenwatchRow({ 'Genome ID': 'aaa', 'Sample accession': '', 'Secondary sample accession': 'ERS1' }),
      pathogenwatchRow({ 'Genome ID': 'bbb', 'Sample accession': '', 'Secondary sample accession': 'ERS1' }),
    ]);
    assert.deepEqual(
      rows.map(r => r.unique_sample),
      ['yes', 'no'],
    );
  });

  it('identifies Enterobase by the strain barcode, not the sample accession', () => {
    // 19% of downloaded strains carry no accession, and hashing that gave
    // them all one id. The barcode is never absent.
    const { rows } = harmonise([goodRow({ Uberstrain: 'SAL_AA7051AA', Sample_accessions: 'SAMN05172401' })], {
      organism: 'senterica',
      maxYear: 2026,
    });
    assert.equal(rows[0].amrnet_id, amrnetId('senterica', 'SAL_AA7051AA'));
  });

  it('gives two accession-less Enterobase strains two ids', () => {
    const { rows } = harmonise(
      [
        goodRow({ Uberstrain: 'SAL_AA0001AA', Sample_accessions: '' }),
        goodRow({ Uberstrain: 'SAL_AA0002AA', Sample_accessions: '' }),
      ],
      { organism: 'senterica', maxYear: 2026 },
    );
    assert.notEqual(rows[0].amrnet_id, rows[1].amrnet_id);
  });

  it('gives one strain served twice by the API one id', () => {
    // 118 strains in senterica and 67 in E. coli came back from paging twice,
    // differing only in `sts`. One strain is one document.
    const { rows } = harmonise(
      [
        goodRow({ Uberstrain: 'SAL_BA2651AA', MLST_Achtman: '413' }),
        goodRow({ Uberstrain: 'SAL_BA2651AA', MLST_Achtman: '413' }),
      ],
      { organism: 'senterica', maxYear: 2026 },
    );
    assert.equal(rows[0].amrnet_id, rows[1].amrnet_id);
  });

  it('reads the barcode off a downloaded strain under either column', () => {
    const base = { _barcode: 'SAL_AA7051AA', strain_name: 'X', country: 'United Kingdom', collection_year: 2024 };
    const withUber = harmonise([{ ...base, uberstrain: 'SAL_AA7051AA' }], { organism: 'senterica', maxYear: 2026 });
    const barcodeOnly = harmonise([base], { organism: 'senterica', maxYear: 2026 });
    assert.equal(withUber.rows[0].amrnet_id, amrnetId('senterica', 'SAL_AA7051AA'));
    assert.equal(barcodeOnly.rows[0].amrnet_id, amrnetId('senterica', 'SAL_AA7051AA'));
  });

  it('still flags two submissions of one isolate as duplicates', () => {
    // Identity moved off the accession; duplicate detection did not.
    const { rows } = harmonise(
      [
        goodRow({ Uberstrain: 'SAL_AA0001AA', Sample_accessions: 'SAMN05172401' }),
        goodRow({ Uberstrain: 'SAL_AA0002AA', Sample_accessions: 'SAMN05172401' }),
      ],
      { organism: 'senterica', maxYear: 2026 },
    );
    assert.notEqual(rows[0].amrnet_id, rows[1].amrnet_id);
    assert.deepEqual(
      rows.map(r => r.unique_sample),
      ['yes', 'no'],
    );
  });
});

describe('normalisers and derived columns', () => {
  it('renames the Enterobase d-prefixed clustering columns to HC', () => {
    const { rows } = run([goodRow({ d0: '1', d150: '305', d2850: '7' })]);
    assert.equal(rows[0].HC0, '1');
    assert.equal(rows[0].HC150, '305');
    assert.equal(rows[0].HC2850, '7');
    assert.ok(!('d150' in rows[0]));
  });

  it('splits the collection date and fills the dashboard DATE field', () => {
    const { rows } = run([goodRow({ Collection_date: '2024-06-15' })]);
    assert.equal(rows[0].year, 2024);
    assert.equal(rows[0].month, 6);
    assert.equal(rows[0].day, 15);
    assert.equal(rows[0].DATE, 2024);
  });

  it('builds collection from the lab contact and the year', () => {
    const { rows } = run([goodRow({ 'Lab Contact': 'Example Lab', Collection_date: '2024' })]);
    assert.equal(rows[0].collection, 'Example Lab 2024');
  });

  it('gives a genome the same id on every run', () => {
    const first = run([goodRow()]).rows[0].amrnet_id;
    const second = run([goodRow()]).rows[0].amrnet_id;
    assert.equal(first, second);
    assert.match(first, /^[0-9a-f]{24}$/);
    assert.notEqual(amrnetId('senterica', 'X'), amrnetId('kpneumo', 'X'));
  });

  it('leaves the rows it was given untouched', () => {
    const input = [goodRow()];
    const snapshot = JSON.parse(JSON.stringify(input));
    run(input);
    assert.deepEqual(input, snapshot);
  });
});

describe('the collection-year bound the pipeline uses', () => {
  // The bound was duplicated inside harmonise() with a `+ 1`, and that copy is
  // the one every reload went through — so parseCollectionDate's own default
  // could be correct while a reload still accepted next year's dates. This
  // exercises harmonise with no maxYear, which is how the loaders call it.
  it('excludes next year when no maxYear is given', () => {
    const nextYear = latestCollectionYear() + 1;
    const { report } = harmonise([goodRow({ Collection_date: `${nextYear}-11-24` })], { organism: 'senterica' });

    assert.equal(report.included, 0);
    assert.equal(report.excluded, 1);
    assert.deepEqual(
      report.exclusions.map(e => e.id),
      ['date-invalid'],
    );
  });

  it('keeps the current year when no maxYear is given', () => {
    const { report } = harmonise([goodRow({ Collection_date: `${latestCollectionYear()}-01-09` })], {
      organism: 'senterica',
    });

    assert.equal(report.included, 1);
    assert.equal(report.excluded, 0);
  });
});

describe('the dry-run report', () => {
  it('counts a mixed batch the way the review screen reads it', () => {
    const { report } = run([
      goodRow({ Sample_accessions: '1' }),
      goodRow({ Sample_accessions: '2', Country: 'Brazil' }),
      goodRow({ Sample_accessions: '3', Country: '' }),
      goodRow({ Sample_accessions: '4', Collection_date: '201906' }),
      goodRow({ Sample_accessions: '5', MLST_Achtman: '' }),
      goodRow({ Sample_accessions: '5' }),
    ]);

    assert.equal(report.total, 6);
    assert.equal(report.included, 2);
    assert.equal(report.excluded, 4);
    assert.equal(report.organism, 'senterica');
    assert.equal(report.source, 'enterobase');

    const byId = Object.fromEntries(report.exclusions.map(e => [e.id, e.count]));
    assert.deepEqual(byId, {
      'country-blank': 1,
      'date-invalid': 1,
      'mlst-blank': 1,
      'duplicate-accession': 1,
    });
    for (const entry of report.exclusions) {
      assert.ok(entry.label, `${entry.id} needs a label for the review screen`);
    }
  });

  it('counts a row once per rule it breaks, not once in total', () => {
    const { report } = run([goodRow({ Country: '', MLST_Achtman: '' })]);
    assert.equal(report.excluded, 1);
    assert.equal(report.exclusions.length, 2);
  });

  it('breaks the included rows down by country and by year', () => {
    const { report } = run([
      goodRow({ Sample_accessions: '1', Country: 'Brazil', Collection_date: '2024' }),
      goodRow({ Sample_accessions: '2', Country: 'Brazil', Collection_date: '2023' }),
      goodRow({ Sample_accessions: '3', Country: 'Kenya', Collection_date: '2024' }),
      goodRow({ Sample_accessions: '4', Country: '', Collection_date: '2024' }),
    ]);
    assert.deepEqual(report.byCountry, [
      { country: 'Brazil', count: 2 },
      { country: 'Kenya', count: 1 },
    ]);
    assert.deepEqual(report.byYear, [
      { year: 2023, count: 1 },
      { year: 2024, count: 2 },
    ]);
  });

  it('refuses an unknown organism rather than guessing a column map', () => {
    assert.throws(() => harmonise([], { organism: 'nosuchbug' }), /unknown organism/);
    assert.throws(() => harmonise([]), /organism is required/);
  });
});

describe('the names the published collections use', () => {
  it('publishes the resistance class count under the name the client reads', () => {
    // engine/download/analyses.js writes Pathogenwatch's CSV header,
    // resistance_class_count, and says the rename belongs to this stage.
    // Kleborate's own module calls it num_resistance_classes, and the
    // K. pneumoniae dashboard reads that name for Pansusceptible, the
    // pansusceptible share by year and by genotype, the mean resistance
    // classes, and the convergence plot's resistance axis.
    const { rows } = harmonise([{ Name: 'g1', Country: 'Kenya', Date: '2019-01-01', resistance_class_count: '4' }], {
      organism: 'kpneumo',
    });
    assert.equal(rows[0].num_resistance_classes, '4');
    assert.ok(!('resistance_class_count' in rows[0]), 'the CSV name should not be published alongside it');
  });

  it('keeps a count of zero, which is what pansusceptible is read from', () => {
    const { rows } = harmonise([{ Name: 'g2', Country: 'Kenya', Date: '2019-01-01', resistance_class_count: '0' }], {
      organism: 'kpneumo',
    });
    // filters.js compares with === '0', so the string has to survive.
    assert.strictEqual(rows[0].num_resistance_classes, '0');
  });

  it('leaves a genome Kleborate never ran on blank rather than calling it zero', () => {
    // QC-failed assemblies carry no Kleborate output at all. Blank means
    // unknown, not pansusceptible, and must not be read as no resistance.
    const { rows } = harmonise([{ Name: 'g3', Country: 'Kenya', Date: '2019-01-01', resistance_class_count: '' }], {
      organism: 'kpneumo',
    });
    assert.strictEqual(rows[0].num_resistance_classes, '');
  });
});

describe('the collections that are curated and not reloaded', () => {
  // styphi and ngono are curated and deliberately left alone, so nothing here
  // runs against a download — these tests exist so that whoever does reload
  // them finds the rules already correct rather than discovering them the hard
  // way. See docs for the Typhi travel field, which must survive any reload.
  const run = (row, organism) => harmonise([row], { organism, maxYear: 2026 });
  const reasons = report => report.exclusions.map(e => e.id);

  it('does not ask S. Typhi for an ST, because it is grouped by genotype', () => {
    // The trap this guards: columnsFor('styphi').mlst is 'ST', and the Typhi
    // download writes its sequence type as 'MLST ST (EnteroBase)'. With
    // mlst-blank applying to every organism, a reload would have found 'ST'
    // blank in all 14,100 genomes and excluded the whole collection.
    const { report } = run({ 'Genome ID': 'g1', Country: 'Kenya', Date: '2024', Genotype: '4.3.1.1.EA1' }, 'styphi');
    assert.ok(!reasons(report).includes('mlst-blank'), 'mlst-blank must not fire for styphi');
    assert.equal(report.included, 1);
  });

  it('asks S. Typhi for the genotype it is actually grouped by', () => {
    const { report } = run({ 'Genome ID': 'g2', Country: 'Kenya', Date: '2024', Genotype: '' }, 'styphi');
    assert.ok(reasons(report).includes('genotype-blank'), 'a Typhi genome with no genotype cannot be placed');
    assert.equal(report.included, 0);
  });

  it('still asks N. gonorrhoeae for an ST, which is its genotype', () => {
    const blank = run({ 'Genome ID': 'g3', Country: 'Kenya', Date: '2024', ST: '' }, 'ngono');
    assert.ok(reasons(blank.report).includes('mlst-blank'));
    // Only mlst-blank is under test here. The gonococcus protocol's own rules
    // also fire on this row, because it carries no NG-MAST, publication or
    // study — they have their own tests.
    const filled = run({ 'Genome ID': 'g4', Country: 'Kenya', Date: '2024', ST: '10241' }, 'ngono');
    assert.ok(!reasons(filled.report).includes('mlst-blank'));
    assert.equal(filled.rows[0].GENOTYPE, 'ST10241');
  });

  it('does not ask N. gonorrhoeae for a Genotyphi genotype', () => {
    const { report } = run({ 'Genome ID': 'g5', Country: 'Kenya', Date: '2024', ST: '10241' }, 'ngono');
    assert.ok(!reasons(report).includes('genotype-blank'), 'genotype-blank is Typhi-only');
  });

  it('reads the second date and country spellings for both, as for kpneumo', () => {
    // Today's column fix went into the Pathogenwatch map, which styphi and
    // ngono share, so a future reload of either already benefits from it.
    // Asserted on the date and country rules alone: for ngono the gonococcus
    // protocol excludes this row for want of an NG-MAST and a publication,
    // which says nothing about whether the two columns were read.
    for (const organism of ['styphi', 'ngono']) {
      const row = { 'Genome ID': 'g6', 'Collection date': '2019-05-04', country: 'Malawi', ST: '1', Genotype: '2.3.1' };
      const { rows, report } = run(row, organism);
      const ids = reasons(report);
      assert.ok(!ids.includes('date-invalid'), `${organism} should read 'Collection date'`);
      assert.ok(!ids.includes('country-blank'), `${organism} should read lower-case 'country'`);
      assert.equal(rows[0].COUNTRY_ONLY, 'Malawi');
      assert.equal(rows[0].year, 2019);
    }
  });
});

describe('the N. gonorrhoeae curation protocol', () => {
  // Louise's notebook, Updated_Gonno_pw_metadata_version2.ipynb, is the
  // specification here. Its exclusion criteria, in its own order:
  //   year or Country missing          -> covered by date-invalid/country-blank
  //   duplicates removed               -> covered by duplicate-accession
  //   study below 20 genomes           -> study-too-small
  //   no literaturelink (PMID)         -> literature-missing
  //   hex digest in ST_mlst/ST_ngstar  -> st-unresolved
  //   NG-Mast missing or 'multiple'    -> ngmast-missing
  // Nothing is reloaded: ngono is curated. These pin the rules so a future
  // reload reproduces the protocol instead of re-deriving it.
  const DIGEST = 'd371386bfd78043adfc99eb0c588940ae01716d2';
  const gono = (overrides = {}) => ({
    'Genome ID': `g${Math.random().toString(36).slice(2)}`,
    Country: 'Kenya',
    Date: '2019',
    ST: '10241',
    'NG-Mast': '1234',
    literaturelink: '38614111',
    'Study accession': 'PRJEB58139',
    ...overrides,
  });
  // A study needs 20 genomes to survive, so the backdrop is 20 of them.
  const bulk = (overrides = {}) => Array.from({ length: 20 }, () => gono(overrides));
  const run = rows => harmonise(rows, { organism: 'ngono', maxYear: 2026 });
  const reasons = report => report.exclusions.map(e => e.id);

  it('keeps a genome that satisfies every criterion', () => {
    const { report } = run(bulk());
    assert.equal(report.included, 20);
    assert.deepEqual(reasons(report), []);
  });

  it('excludes a hex digest standing in for an ST', () => {
    const { report } = run([...bulk(), gono({ ST: DIGEST })]);
    assert.ok(reasons(report).includes('st-unresolved'));
    assert.equal(report.exclusions.find(e => e.id === 'st-unresolved').count, 1);
  });

  it('excludes a digest in the NG-STAR column too', () => {
    const { report } = run([...bulk(), gono({ ST_ngstar: DIGEST })]);
    assert.ok(reasons(report).includes('st-unresolved'));
  });

  it('does not mistake a long numeric ST for a digest', () => {
    // '12345678' is eight characters and all hex, but it is a plausible ST.
    const { report } = run(bulk({ ST: '12345678' }));
    assert.ok(!reasons(report).includes('st-unresolved'));
    assert.equal(report.included, 20);
  });

  it("excludes NG-MAST reported as 'multiple', and a blank one", () => {
    const multiple = run([...bulk(), gono({ 'NG-Mast': 'multiple' })]);
    assert.equal(multiple.report.exclusions.find(e => e.id === 'ngmast-missing').count, 1);
    // '-' is the protocol's sentinel, replaced with NA before the mask runs.
    const dash = run([...bulk(), gono({ 'NG-Mast': '-' })]);
    assert.equal(dash.report.exclusions.find(e => e.id === 'ngmast-missing').count, 1);
  });

  it('excludes a genome with no publication, including pandas leftovers', () => {
    for (const value of ['', 'nan', 'NaN', 'None', '<NA>']) {
      const { report } = run([...bulk(), gono({ literaturelink: value })]);
      assert.equal(
        report.exclusions.find(e => e.id === 'literature-missing')?.count,
        1,
        `'${value}' should count as no publication`,
      );
    }
  });

  it('excludes every genome of a study below the threshold', () => {
    // 19 is under, 20 is the threshold itself.
    const { report } = run([...bulk(), ...Array.from({ length: 19 }, () => gono({ 'Study accession': 'PRJEB50649' }))]);
    assert.equal(report.exclusions.find(e => e.id === 'study-too-small').count, 19);
    assert.equal(report.included, 20);
  });

  it('keeps a study that exactly meets the threshold', () => {
    const { report } = run(Array.from({ length: MIN_STUDY_GENOMES }, () => gono({ 'Study accession': 'PRJEB2090' })));
    assert.equal(report.included, MIN_STUDY_GENOMES);
  });

  it('leaves a genome with no study accession alone rather than excluding it', () => {
    // Checked against the collection Louise curated: 11,211 of its genomes
    // carry no study accession and she excludes only 14 of them. An unknown
    // study is not a small one.
    const rows = Array.from({ length: 5 }, () => gono({ 'Study accession': '', 'Project accession': '' }));
    const { report } = run(rows);
    assert.ok(!reasons(report).includes('study-too-small'));
    assert.equal(report.included, 5);
  });

  it('falls back to the project accession when the study accession is blank', () => {
    // The protocol fills missing study accessions from 'Project accession'
    // before it counts studies, which saved 236 of 250 genomes.
    const rows = Array.from({ length: 20 }, () => gono({ 'Study accession': '', 'Project accession': 'PRJEB36482' }));
    const { report } = run(rows);
    assert.equal(report.included, 20);
  });

  it("leaves the other collections' own protocols alone", () => {
    // S. aureus keeps its digests as a genotype of one — a separate decision,
    // and one these ngono rules must not quietly make for it.
    const { rows, report } = harmonise([pathogenwatchRow({ ST: DIGEST })], {
      organism: 'saureus',
      maxYear: 2026,
    });
    assert.equal(rows[0].GENOTYPE, `ST${DIGEST}`);
    assert.ok(!report.exclusions.some(e => e.id === 'st-unresolved'));
  });
});

describe('PURPOSE OF SAMPLING', () => {
  // Every collection but styphi and ngono is an unreviewed upstream download,
  // and the field says so. The two curated ones are left alone: their curation
  // owns the value, and the engine writing one would overwrite it.
  const purposeOf = (row, organism) => harmonise([row], { organism, maxYear: 2026 }).rows[0]['PURPOSE OF SAMPLING'];

  it('marks an Enterobase collection as not targeted', () => {
    assert.equal(purposeOf(goodRow(), 'senterica'), 'Non Targeted [Other]');
  });

  it('marks a Pathogenwatch collection as not targeted', () => {
    assert.equal(purposeOf(pathogenwatchRow(), 'saureus'), 'Non Targeted [Other]');
    assert.equal(purposeOf(pathogenwatchRow(), 'strepneumo'), 'Non Targeted [Other]');
    assert.equal(purposeOf(pathogenwatchRow(), 'kpneumo'), 'Non Targeted [Other]');
  });

  it('leaves the curated collections without the field', () => {
    assert.equal(purposeOf(pathogenwatchRow(), 'styphi'), undefined);
    assert.equal(purposeOf(pathogenwatchRow(), 'ngono'), undefined);
  });

  it('marks an excluded row too, since the field describes the download', () => {
    // A row the rules throw out is still an uncurated upstream record, and the
    // published collections keep excluded rows flagged rather than dropped.
    const { rows } = harmonise([goodRow({ Country: '' })], { organism: 'senterica', maxYear: 2026 });
    assert.equal(rows[0]['PURPOSE OF SAMPLING'], 'Non Targeted [Other]');
  });
});
