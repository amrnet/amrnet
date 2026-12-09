/**
 * Fetching the Enterobase HierCC.
 *
 * The payloads are real: `SALMONELLA_ST` is what the live API returned for
 * Salmonella cgMLST_v2 ST 12196 and `ECOLI_ST` for E. coli cgMLST ST 1, both
 * on 9 December 2026, trimmed only of fields nothing reads.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  HIERCC_MAX_QUERY,
  HIERCC_PAUSE_MS,
  HIERCC_SCHEME,
  attachHierCC,
  cgmlstSt,
  fetchHierCC,
  hierccBatches,
  hierccUrl,
  readHierCC,
  stsToFetch,
} from './hiercc.js';

const SALMONELLA_ST = {
  ST_id: '12196',
  st_barcode: 'SAW_FA7390AA_ST',
  info: {
    hierCC: {
      d0: '12196',
      d2: '10419',
      d5: '10419',
      d10: '3353',
      d20: '2652',
      d50: '536',
      d100: '536',
      d150: '536',
      d200: '536',
      d400: '536',
      d900: '536',
      d2000: '2',
      d2600: '2',
      d2850: '2',
    },
    // The previous assignment, which disagrees: d2000 is 143 here.
    hierCCv0: { d0: 12196, d2000: 143, d2850: 2 },
    lin_code: '0-0-0-1-0-0-0-0-2-0-1-0-3',
  },
};

const ECOLI_ST = {
  ST_id: '1',
  info: {
    // E. coli's levels are not Salmonella's: d1100, d1500 and d2350 exist
    // here and d150, d900, d2600 and d2850 do not.
    hierCC: {
      d0: '1',
      d2: '1',
      d5: '1',
      d10: '1',
      d20: '1',
      d50: '1',
      d100: '1',
      d200: '1',
      d400: '1',
      d1100: '1',
      d1500: '1',
      d2000: '1',
      d2350: '1',
    },
    lin_code: '0-1-20-0-0-0-1-0-0-0-0-0-0',
  },
};

/** A straindata record carrying only the schemes these tests read. */
const strain = (scheme, stId, extra = {}) => ({ sts: [{ scheme_name: scheme, st_id: stId }], ...extra });

const ENV = { ENTEROBASE_API_TOKEN: 'sal-token', ENTEROBASE_ECOLI_API_TOKEN: 'eco-token' };

describe('which scheme each database clusters under', () => {
  it('knows that Salmonella is cgMLST_v2 and E. coli is cgMLST', () => {
    // A database has one and not the other, so asking for the wrong scheme
    // returns nothing rather than failing loudly.
    assert.equal(HIERCC_SCHEME.senterica, 'cgMLST_v2');
    assert.equal(HIERCC_SCHEME.ecoli, 'cgMLST');
  });

  it('reads the cgMLST ST off a strain', () => {
    assert.equal(cgmlstSt(strain('cgMLST_v2', 12196), 'senterica'), '12196');
    assert.equal(cgmlstSt(strain('cgMLST', 1), 'ecoli'), '1');
  });

  it('gives nothing for the other database’s scheme', () => {
    assert.equal(cgmlstSt(strain('cgMLST', 1), 'senterica'), null);
  });

  it('gives nothing for a negative or absent ST', () => {
    assert.equal(cgmlstSt(strain('cgMLST_v2', -87496), 'senterica'), null);
    assert.equal(cgmlstSt({ sts: [] }, 'senterica'), null);
    assert.equal(cgmlstSt({}, 'senterica'), null);
  });

  it('refuses a database it has no scheme for', () => {
    assert.throws(() => cgmlstSt(strain('cgMLST', 1), 'kpneumo'), /unknown database/);
  });
});

describe('stsToFetch', () => {
  it('asks once per ST, not once per strain', () => {
    // 828,353 Salmonella strains share 710,850 cgMLST STs.
    const strains = [strain('cgMLST_v2', 12196), strain('cgMLST_v2', 12196), strain('cgMLST_v2', 999)];
    assert.deepEqual(stsToFetch(strains, 'senterica'), ['12196', '999']);
  });

  it('leaves out the strains with no ST to ask about', () => {
    assert.deepEqual(stsToFetch([strain('cgMLST_v2', -1), {}], 'senterica'), []);
  });
});

describe('hierccBatches', () => {
  it('caps a batch by the number of ids', () => {
    const ids = Array.from({ length: 1200 }, (_, i) => String(i));
    const batches = hierccBatches(ids, { batchSize: 500 });
    assert.deepEqual(
      batches.map(b => b.length),
      [500, 500, 200],
    );
  });

  it('caps a batch by the URL length as well', () => {
    // What ended a request was the 4KB request line: 400 E. coli ids answered
    // at 3,389 characters and 500 failed with HTTP 400 at 4,225.
    const ids = Array.from({ length: 500 }, () => '123456');
    const batches = hierccBatches(ids, { batchSize: 500, maxQueryLength: 70 });
    for (const batch of batches) assert.ok(batch.join(',').length <= 70, batch.join(',').length);
    assert.ok(batches.length > 1);
  });

  it('never returns an empty batch, and loses no id', () => {
    const ids = Array.from({ length: 37 }, (_, i) => String(i));
    const batches = hierccBatches(ids, { batchSize: 10, maxQueryLength: 12 });
    for (const batch of batches) assert.ok(batch.length > 0);
    assert.deepEqual(batches.flat(), ids);
  });

  it('still sends an id longer than the whole budget, alone', () => {
    const batches = hierccBatches(['1', 'x'.repeat(99)], { maxQueryLength: 10 });
    assert.deepEqual(batches, [['1'], ['x'.repeat(99)]]);
  });

  it('has a default budget under the 4KB request line', () => {
    assert.ok(HIERCC_MAX_QUERY < 4096);
  });
});

describe('hierccUrl', () => {
  it('leaves the commas unencoded', () => {
    // `%2C` makes every separator three times as long against the length
    // limit, and a comma is legal in a query string.
    const url = hierccUrl('ecoli', 'cgMLST', ['1', '2', '3']);
    assert.ok(url.includes('st_id=1,2,3'), url);
    assert.ok(!url.includes('%2C'), url);
  });

  it('asks for as many records as it sends ids', () => {
    assert.ok(hierccUrl('ecoli', 'cgMLST', ['1', '2']).endsWith('limit=2'));
  });
});

describe('readHierCC', () => {
  it('reads every clustering level the payload names', () => {
    const { levels } = readHierCC(SALMONELLA_ST);
    assert.equal(levels.d2850, '2');
    assert.equal(levels.d400, '536');
    assert.equal(Object.keys(levels).length, 14);
  });

  it('assumes no fixed set of levels', () => {
    // E. coli has d1100, d1500 and d2350; Salmonella has none of them.
    const { levels } = readHierCC(ECOLI_ST);
    assert.equal(levels.d2350, '1');
    assert.ok(!('d2850' in levels));
  });

  it('reads the current assignment, not the previous one', () => {
    // hierCCv0 says d2000 is 143 where hierCC says 2.
    assert.equal(readHierCC(SALMONELLA_ST).levels.d2000, '2');
  });

  it('keeps the d names, because normaliseHcColumns is what renames them', () => {
    const { levels } = readHierCC(SALMONELLA_ST);
    assert.ok('d2850' in levels);
    assert.ok(!('HC2850' in levels));
  });

  it('ignores anything in hierCC that is not a level', () => {
    const { levels } = readHierCC({ info: { hierCC: { d5: '1', lineage: 'x', '': '2' } } });
    assert.deepEqual(levels, { d5: '1' });
  });

  it('reads the LINcode out of the same payload', () => {
    assert.equal(readHierCC(SALMONELLA_ST).linCode, '0-0-0-1-0-0-0-0-2-0-1-0-3');
  });

  it('gives nothing for an ST with no clustering', () => {
    assert.equal(readHierCC({ ST_id: '1', info: {} }), null);
    assert.equal(readHierCC({}), null);
  });
});

describe('fetchHierCC', () => {
  it('batches the STs and returns one entry each', async () => {
    const asked = [];
    const fetchImpl = async url => {
      asked.push(url);
      const ids = /st_id=([^&]*)/.exec(url)[1].split(',');
      return {
        ok: true,
        status: 200,
        json: async () => ({ STs: ids.map(id => ({ ...SALMONELLA_ST, ST_id: id })) }),
      };
    };
    const ids = Array.from({ length: 5 }, (_, i) => String(i + 1));
    const clustering = await fetchHierCC('senterica', ids, { fetchImpl, env: ENV, batchSize: 2, pauseMs: 0 });

    assert.equal(asked.length, 3);
    assert.equal(clustering.size, 5);
    assert.equal(clustering.get('3').levels.d2850, '2');
  });

  it('asks the database’s own scheme', async () => {
    let seen = '';
    const fetchImpl = async url => {
      seen = url;
      return { ok: true, status: 200, json: async () => ({ STs: [] }) };
    };
    await fetchHierCC('ecoli', ['1'], { fetchImpl, env: ENV, pauseMs: 0 });
    assert.ok(seen.includes('/ecoli/cgMLST/sts'), seen);
  });

  it('reports progress as STs, not as requests', async () => {
    const progress = [];
    const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ STs: [] }) });
    await fetchHierCC('senterica', ['1', '2', '3'], {
      fetchImpl,
      env: ENV,
      batchSize: 2,
      pauseMs: 0,
      onBatch: (done, total) => progress.push([done, total]),
    });
    assert.deepEqual(progress, [
      [2, 3],
      [3, 3],
    ]);
  });

  it('leaves out an ST the API returned without a clustering', async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ STs: [{ ST_id: '1', info: {} }, SALMONELLA_ST] }),
    });
    const clustering = await fetchHierCC('senterica', ['1', '12196'], { fetchImpl, env: ENV, pauseMs: 0 });
    assert.ok(!clustering.has('1'));
    assert.ok(clustering.has('12196'));
  });

  it('refuses a database it has no scheme for', async () => {
    await assert.rejects(() => fetchHierCC('kpneumo', ['1'], { env: ENV, pauseMs: 0 }), /unknown database/);
  });

  it('waits between requests by default, as the API notes ask', () => {
    // enterobase.readthedocs.io/en/latest/api/about-the-api.html: pause one
    // to two seconds, the API is for small live queries not bulk dumps.
    assert.ok(HIERCC_PAUSE_MS >= 1000);
  });
});

describe('attachHierCC', () => {
  it('puts each clustering on the strains that share its ST', () => {
    const strains = [strain('cgMLST_v2', 12196), strain('cgMLST_v2', 12196), strain('cgMLST_v2', 999)];
    const clustering = new Map([['12196', readHierCC(SALMONELLA_ST)]]);
    assert.equal(attachHierCC(strains, 'senterica', clustering), 2);
    assert.equal(strains[0].hierCC.levels.d2850, '2');
    assert.equal(strains[1].hierCC.levels.d2850, '2');
    assert.ok(!('hierCC' in strains[2]));
  });

  it('leaves a strain alone when nothing was fetched for it', () => {
    const strains = [strain('cgMLST_v2', -1)];
    assert.equal(attachHierCC(strains, 'senterica', new Map()), 0);
    assert.ok(!('hierCC' in strains[0]));
  });
});
