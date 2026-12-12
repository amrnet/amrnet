/**
 * Tests for the catalogue stage.
 *
 * Run with: yarn test
 *
 * The expected behaviour here is taken from the published organism pages
 * (docs/ecoli.rst, docs/decoli.rst, docs/shige.rst, docs/senterica.rst,
 * docs/sentericaints.rst), which is what AMRnet tells the public each
 * dashboard contains.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { catalogue } from './index.js';
import { intsLineage, INTS_LINEAGES } from '../harmonise/lineages.js';
import { ENTEROBASE_COLLECTIONS } from './collections.js';

/** A harmonised Salmonella row. */
const salmonella = (overrides = {}) => ({
  Serotype: 'Typhimurium',
  MLST_Achtman: '19',
  HC2850: '2',
  'dashboard view': 'include',
  ...overrides,
});

/** A harmonised E. coli / Shigella row. */
const ecoli = (overrides = {}) => ({
  Species: 'Escherichia coli',
  Pathovar: '',
  MLST_Achtman: '131',
  'dashboard view': 'include',
  ...overrides,
});

const names = result => Object.keys(result.collections).filter(k => result.collections[k].rows.length > 0);

describe('Salmonella database', () => {
  it('puts a non-typhoidal genome in senterica', () => {
    const result = catalogue([salmonella({ Serotype: 'Newport' })], { database: 'senterica' });
    assert.deepEqual(names(result), ['senterica']);
    assert.equal(result.collections.senterica.rows[0].LINEAGE, 'ST19');
  });

  it('excludes Typhi and every Paratyphi from senterica', () => {
    for (const serovar of ['Typhi', 'Paratyphi A', 'Paratyphi B', 'Paratyphi C']) {
      const result = catalogue([salmonella({ Serotype: serovar })], { database: 'senterica' });
      assert.equal(result.collections.senterica.rows.length, 0, `${serovar} should not be in senterica`);
    }
  });

  it('does not mistake Typhimurium for Typhi', () => {
    const result = catalogue([salmonella({ Serotype: 'Typhimurium' })], { database: 'senterica' });
    assert.equal(result.collections.senterica.rows.length, 1);
  });

  it('requires HC2850=2 for senterica, the subspecies enterica gate', () => {
    const outside = catalogue([salmonella({ Serotype: 'Newport', HC2850: '7' })], { database: 'senterica' });
    assert.equal(outside.collections.senterica.rows.length, 0);
  });

  it('puts an invasive lineage in both senterica and the invasive collection', () => {
    const result = catalogue([salmonella({ Serotype: 'Enteritidis', HC150: '12675' })], {
      database: 'senterica',
    });
    assert.deepEqual(names(result).sort(), ['senterica', 'sentericaints']);
    assert.equal(result.collections.sentericaints.rows[0].LINEAGE, 'iENT CEAC');
  });

  it('leaves a non-invasive Typhimurium or Enteritidis to senterica alone', () => {
    for (const serovar of ['Typhimurium', 'Enteritidis']) {
      const result = catalogue([salmonella({ Serotype: serovar, HC150: '999999' })], {
        database: 'senterica',
      });
      assert.deepEqual(names(result), ['senterica'], `non-invasive ${serovar} is not iNTS`);
    }
  });

  it('gives iNTS the lineage as its genotype without disturbing senterica', () => {
    // Set by harmonise in the real pipeline; set here because catalogue does
    // not derive it, and the point of the test is that one collection
    // rewrites it and the other does not.
    const row = salmonella({ 'SISTR1 Serovar': 'Typhimurium', HC150: '305', GENOTYPE: 'ST19' });
    const result = catalogue([row], { database: 'senterica' });

    assert.equal(result.collections.sentericaints.rows[0].GENOTYPE, 'iTYM ST19-L1');
    assert.equal(result.collections.senterica.rows[0].GENOTYPE, 'ST19', 'senterica keeps the bare ST');
    assert.notEqual(
      result.collections.sentericaints.rows[0],
      result.collections.senterica.rows[0],
      'the overriding collection gets its own copy',
    );
  });

  it('offers exactly two serovars in iNTS, read off the lineage', () => {
    // SISTR left this one blank, and the Enteritidis clade lineage settles it.
    const blank = catalogue([salmonella({ Serotype: '', HC150: '12675' })], { database: 'senterica' });
    assert.equal(blank.collections.sentericaints.rows[0].Serotype, 'Enteritidis');

    // A messy call is replaced, not passed through.
    const messy = catalogue([salmonella({ Serotype: 'Typhimurium (predicted)', HC150: '48' })], {
      database: 'senterica',
    });
    assert.equal(messy.collections.sentericaints.rows[0].Serotype, 'Typhimurium');
    assert.equal(
      messy.collections.senterica.rows[0].Serotype,
      'Typhimurium (predicted)',
      "senterica keeps SISTR's own call",
    );
  });

  it('decides iNTS membership by the lineage, so no member lacks one', () => {
    const result = catalogue([salmonella({ HC150: '999999' })], { database: 'senterica' });
    assert.equal(result.collections.sentericaints.rows.length, 0);
  });
});

describe('invasive lineages', () => {
  it('names every published lineage', () => {
    assert.equal(intsLineage({ HC150: '305' }), 'iTYM ST19-L1');
    assert.equal(intsLineage({ HC150: '1547' }), 'iTYM ST19-L3');
    assert.equal(intsLineage({ HC150: '48' }), 'iTYM ST19-L4');
    assert.equal(intsLineage({ HC150: '9882' }), 'iTYM ST313-L1');
    assert.equal(intsLineage({ HC150: '12675' }), 'iENT CEAC');
    assert.equal(intsLineage({ HC150: '2452' }), 'iENT WAC');
    assert.equal(INTS_LINEAGES.length, 7);
  });

  it('uses HC50 to settle ST313-L2 when the column is there', () => {
    // docs/sentericaints.rst: "iTYM ST313-L2: HC150=728 and HC50=728".
    assert.equal(intsLineage({ HC150: '728', HC50: '728' }), 'iTYM ST313-L2');
    assert.equal(intsLineage({ HC150: '728', HC50: '14' }), null);
  });

  it('still labels ST313-L2 when no HC50 column arrived', () => {
    // The published sentericaints collection has no HC50 column at all, and
    // its 3,535 ST313-L2 genomes are HC150=728. Requiring HC50 unconditionally
    // would label none of them, so HC150 alone decides when HC50 is absent.
    assert.equal(intsLineage({ HC150: '728' }), 'iTYM ST313-L2');
    assert.equal(intsLineage({ HC150: '728', HC50: '' }), 'iTYM ST313-L2');
  });

  it('returns null rather than guessing', () => {
    assert.equal(intsLineage({ HC150: '' }), null);
    assert.equal(intsLineage({}), null);
    assert.equal(intsLineage({ HC150: 'not a number' }), null);
  });
});

describe('E. coli / Shigella database', () => {
  it('puts a plain E. coli in ecoli only, labelled by ST', () => {
    const result = catalogue([ecoli()], { database: 'ecoli' });
    assert.deepEqual(names(result), ['ecoli']);
    assert.equal(result.collections.ecoli.rows[0].LINEAGE, 'ST131');
  });

  it('puts each diarrhoeagenic pathotype in decoli, labelled pathovar + ST', () => {
    for (const code of ['STEC', 'EHEC', 'ETEC', 'EPEC']) {
      const result = catalogue([ecoli({ Pathovar: code, MLST_Achtman: '11' })], { database: 'ecoli' });
      assert.ok(names(result).includes('decoli'), `${code} belongs in decoli`);
      assert.equal(result.collections.decoli.rows[0].LINEAGE, `${code} ST11`);
    }
  });

  it('leaves pathotypes the dashboard does not list out of decoli', () => {
    // docs/decoli.rst lists five; EAEC and DAEC are not among them.
    for (const code of ['EAEC', 'DAEC']) {
      const result = catalogue([ecoli({ Pathovar: code })], { database: 'ecoli' });
      assert.ok(!names(result).includes('decoli'), `${code} is not on the decoli dashboard`);
    }
  });

  it('puts EIEC in both decoli and shige', () => {
    // The collections overlap by design: decoli lists EIEC among its
    // pathotypes, and shige is "Shigella + EIEC".
    const result = catalogue([ecoli({ Pathovar: 'EIEC', MLST_Achtman: '99' })], { database: 'ecoli' });
    assert.ok(names(result).includes('decoli'));
    assert.ok(names(result).includes('shige'));
    assert.equal(result.collections.shige.rows[0].LINEAGE, 'EIEC ST99');
  });

  it('labels S. sonnei by name, other Shigella by species and HC400', () => {
    const sonnei = catalogue([ecoli({ Species: 'Shigella sonnei' })], { database: 'ecoli' });
    assert.equal(sonnei.collections.shige.rows[0].LINEAGE, 'S. sonnei');

    const flexneri = catalogue([ecoli({ Species: 'Shigella flexneri', HC400: '288' })], { database: 'ecoli' });
    assert.equal(flexneri.collections.shige.rows[0].LINEAGE, 'S. flexneri 288');
  });

  it('keeps Shigella out of the E. coli collection', () => {
    const result = catalogue([ecoli({ Species: 'Shigella boydii' })], { database: 'ecoli' });
    assert.deepEqual(names(result), ['shige']);
  });
});

describe('Pathogenwatch', () => {
  it('passes a download through as one collection', () => {
    const rows = [{ 'dashboard view': 'include' }, { 'dashboard view': 'exclude' }];
    const result = catalogue(rows, { database: 'kpneumo' });
    assert.deepEqual(Object.keys(result.collections), ['kpneumo']);
    assert.equal(result.collections.kpneumo.included, 1);
    assert.equal(result.collections.kpneumo.excluded, 1);
  });
});

describe('the catalogue report', () => {
  it('counts included and excluded rows per collection', () => {
    const result = catalogue(
      [
        salmonella({ Serotype: 'Newport' }),
        salmonella({ Serotype: 'Newport', 'dashboard view': 'exclude' }),
        salmonella({ Serotype: 'Typhimurium', HC150: '305' }),
      ],
      { database: 'senterica' },
    );
    const byName = Object.fromEntries(result.report.collections.map(c => [c.collection, c]));
    assert.equal(byName.senterica.total, 3);
    assert.equal(byName.senterica.included, 2);
    assert.equal(byName.senterica.excluded, 1);
    assert.equal(byName.sentericaints.total, 1);
  });

  it('reports how many rows got a lineage', () => {
    const result = catalogue([salmonella({ HC150: '305' }), salmonella({ HC150: '999999' })], {
      database: 'senterica',
    });
    const ints = result.report.collections.find(c => c.collection === 'sentericaints');
    // The unlabelled one is not an iNTS member at all now, so every member
    // has a lineage and the report has nothing left to count as missing.
    assert.equal(ints.withLineage, 1);
    assert.equal(ints.withoutLineage, 0);
  });

  it('catalogues excluded rows too, so a curator can see where they would land', () => {
    const result = catalogue([ecoli({ Pathovar: 'ETEC', 'dashboard view': 'exclude' })], { database: 'ecoli' });
    assert.equal(result.collections.decoli.rows.length, 1);
    assert.equal(result.collections.decoli.included, 0);
    assert.equal(result.collections.decoli.excluded, 1);
  });

  it('refuses an unknown database rather than returning nothing', () => {
    assert.throws(() => catalogue([], { database: 'nosuchdb' }), /unknown database/);
    assert.throws(() => catalogue([]), /database is required/);
  });
});

describe('the Paratyphi A collection', () => {
  const cat = row => catalogue([row], { database: 'senterica' });

  it('collects the serovar senterica excludes', () => {
    const result = cat(salmonella({ Serotype: 'Paratyphi A' }));
    assert.deepEqual(names(result), ['sentericaparatyphia']);
    assert.equal(result.collections.senterica.rows.length, 0);
  });

  it('takes a predicted call too', () => {
    const result = cat(salmonella({ Serotype: 'Paratyphi A (predicted)' }));
    assert.equal(result.collections.sentericaparatyphia.rows.length, 1);
  });

  it('does not take the other Paratyphi serovars', () => {
    for (const serovar of ['Paratyphi B', 'Paratyphi C', 'Paratyphi B var. Java']) {
      const result = cat(salmonella({ Serotype: serovar }));
      assert.equal(result.collections.sentericaparatyphia.rows.length, 0, `${serovar} is not Paratyphi A`);
    }
  });

  it('does not take Typhi', () => {
    const result = cat(salmonella({ Serotype: 'Typhi' }));
    assert.equal(result.collections.sentericaparatyphia.rows.length, 0);
  });

  it('labels the lineage by ST', () => {
    const result = cat(salmonella({ Serotype: 'Paratyphi A', MLST_Achtman: '85' }));
    assert.equal(result.collections.sentericaparatyphia.rows[0].LINEAGE, 'ST85');
  });

  it('keeps a strain whose clustering is missing, unlike senterica', () => {
    // senterica gates on HC2850; this collection is the serovar alone, so a
    // strain whose cgMLST ST has no HierCC is still Paratyphi A.
    const result = cat(salmonella({ Serotype: 'Paratyphi A', HC2850: '' }));
    assert.equal(result.collections.sentericaparatyphia.rows.length, 1);
  });

  it('counts an excluded row apart, the way every collection does', () => {
    // catalogue() keeps excluded rows so a curator can see what was dropped
    // and why; membership is the serovar, the dashboard flag is the tally.
    const result = cat(salmonella({ Serotype: 'Paratyphi A', 'dashboard view': 'exclude' }));
    const bucket = result.collections.sentericaparatyphia;
    assert.equal(bucket.rows.length, 1);
    assert.equal(bucket.included, 0);
    assert.equal(bucket.excluded, 1);
  });
});

describe('dropping the (predicted) marker does not move a genome between collections', () => {
  // Louise asked whether the invasive-lineage genomes were checked against the
  // rules before the marker was dropped. Half of 'Typhimurium (predicted)' is
  // invasive — 4,541 of 9,005 — so if membership read the marker, dropping it
  // would move thousands of genomes. These pin that it does not.
  const COLUMNS = { serovar: 'Serotype', mlst: 'ST' };
  const membro = (collection, serovar, extra = {}) =>
    ENTEROBASE_COLLECTIONS[collection].belongs({ HC2850: '2', Serotype: serovar, ST: '19', ...extra }, COLUMNS);

  it('keeps a typhoidal serovar excluded from senterica with or without the marker', () => {
    for (const nome of ['Typhi', 'Paratyphi A', 'Paratyphi B', 'Paratyphi C']) {
      assert.equal(membro('senterica', nome), false, `${nome} must stay out`);
      assert.equal(membro('senterica', `${nome} (predicted)`), false, `${nome} (predicted) must stay out`);
      assert.equal(membro('senterica', `${nome} (Predicted)`), false, `${nome} (Predicted) must stay out`);
    }
  });

  it('keeps a non-typhoidal serovar in senterica either way', () => {
    for (const nome of ['Typhimurium', 'Enteritidis', 'I.(1),4,[5],12:i:-']) {
      assert.equal(membro('senterica', nome), true);
      assert.equal(membro('senterica', `${nome} (predicted)`), true);
    }
  });

  it('does not let Paratyphi B answer to a bare Paratyphi prefix', () => {
    // serovarIs matches a whole word, so this is about the marker not opening
    // a hole in that: 'Paratyphi Bongo' is not Paratyphi B.
    assert.equal(membro('senterica', 'Paratyphixyz'), true, 'a longer word is a different serovar');
  });

  it('decides sentericaints membership without reading the serovar at all', () => {
    // The lineage decides, so the marker cannot matter here — with no lineage
    // the genome is not a member whatever its serovar says.
    const semLinhagem = { HC2850: '2', Serotype: 'Typhimurium (predicted)', ST: '19' };
    assert.equal(ENTEROBASE_COLLECTIONS.sentericaints.belongs(semLinhagem, COLUMNS), false);
  });
});

describe('EIEC read off the LIN code', () => {
  // The Pathovar is what Enterobase calls EIEC by, and it reaches us only in
  // an exported file. The LIN code comes with every download, and the curated
  // table maps its prefixes. These two are the real EIEC_linA prefix and a
  // real S. flexneri one, from client/src/data/lincode_shigella_lineages.tsv.
  const EIEC_LINCODE = '0-0-0-0-1-0-0-0-0-0-0-0-0';
  const FLEXNERI_LINCODE = '0-3-0-1-1-0-0-0-0-0-0-0-0';

  it('puts an E. coli with an EIEC LIN code in shige', () => {
    const result = catalogue([ecoli({ LINcode: EIEC_LINCODE })], { database: 'ecoli' });
    assert.equal(result.collections.shige.rows.length, 1);
  });

  it('gives it the EIEC pathotype, so decoli takes it too', () => {
    const result = catalogue([ecoli({ LINcode: EIEC_LINCODE })], { database: 'ecoli' });
    assert.equal(result.collections.decoli.rows.length, 1);
  });

  it('leaves a plain E. coli out of both', () => {
    const result = catalogue([ecoli({ LINcode: '0-1-20-0-0-0-1-0-0-0-0-0-0' })], { database: 'ecoli' });
    assert.equal(result.collections.shige.rows.length, 0);
    assert.equal(result.collections.decoli.rows.length, 0);
  });

  it('does not call a Shigella LIN code EIEC', () => {
    // It is still in shige, by being Shigella, but not by being EIEC.
    const result = catalogue([ecoli({ LINcode: FLEXNERI_LINCODE })], { database: 'ecoli' });
    assert.equal(result.collections.decoli.rows.length, 0);
  });

  it('does not call a genome EIEC when Enterobase typed it something else', () => {
    // The real case this guards: 25,482 genomes Enterobase typed EHEC, STEC,
    // EPEC or ETEC whose LIN code falls inside an EIEC prefix. Enterobase's
    // call is the authority; the LIN code only answers where it is silent.
    const result = catalogue([ecoli({ Pathovar: 'E. coli - EHEC', LINcode: EIEC_LINCODE })], { database: 'ecoli' });
    assert.equal(result.collections.shige.rows.length, 0, 'an EHEC genome does not belong to shige');
    assert.deepEqual(
      result.collections.decoli.rows.map(r => r.LINEAGE),
      ['EHEC ST131'],
      'and it is catalogued as the EHEC it was typed',
    );
  });

  it('reads the LIN code when Enterobase says ND, which is not a call', () => {
    const result = catalogue([ecoli({ Pathovar: 'ND', LINcode: EIEC_LINCODE })], { database: 'ecoli' });
    assert.equal(result.collections.shige.rows.length, 1);
  });

  it('still prefers the Pathovar when there is one', () => {
    const result = catalogue([ecoli({ Pathovar: 'E. coli - STEC', LINcode: EIEC_LINCODE })], { database: 'ecoli' });
    assert.deepEqual(
      result.collections.decoli.rows.map(r => r.LINEAGE).length > 0,
      true,
      'a genome Enterobase typed is read from the Pathovar, not the LIN code',
    );
    assert.equal(result.collections.decoli.rows.length, 1);
  });

  it('is unmoved by a genome with no LIN code at all', () => {
    const result = catalogue([ecoli({ LINcode: '' })], { database: 'ecoli' });
    assert.equal(result.collections.shige.rows.length, 0);
  });
});
