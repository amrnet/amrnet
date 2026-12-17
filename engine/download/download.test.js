/**
 * Tests for the download stage.
 *
 * Neither upstream has a sandbox and the Pathogenwatch key is awaiting
 * rotation, so these drive the clients with a fake fetch over the response
 * shapes pf-webspyder reads in production. That tests the paging, the
 * filtering and the failure handling — the logic that is ours — but it cannot
 * tell us the real API still looks like this. Where a shape is assumed rather
 * than observed, the test says so.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attachSideData, readDownload } from './artifact.js';
import { countStrains, fetchStrainData } from './enterobase.js';
import { enterobaseToken, pathogenwatchKey, required } from './config.js';
import { fetchJson } from './http.js';
import { countUpstream, databaseFor, download } from './index.js';
import { countGenomes, fetchGenomeIds, fetchGenomeSummaries, fetchGenomes, passedQc } from './pathogenwatch.js';

const ENV = {
  PATHOGENWATCH_API_KEY: 'test-key',
  ENTEROBASE_API_TOKEN: 'test-senterica-token',
  ENTEROBASE_ECOLI_API_TOKEN: 'test-ecoli-token',
};

/**
 * A fetch that replies from a list of handlers, recording what it was asked.
 *
 * @param {Array<{match: RegExp|Function, reply: object|Function, status?: number}>} handlers Handlers.
 * @returns {Function & {calls: object[]}} The fake fetch.
 */
function fakeFetch(handlers) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body });
    for (const handler of handlers) {
      const matched = typeof handler.match === 'function' ? handler.match(url, init) : handler.match.test(url);
      if (!matched) continue;
      const status = handler.status ?? 200;
      const payload = typeof handler.reply === 'function' ? handler.reply(url, init) : handler.reply;
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => payload,
      };
    }
    throw new Error(`no handler for ${url}`);
  };
  impl.calls = calls;
  return impl;
}

describe('config', () => {
  it('refuses a missing credential by name', () => {
    assert.throws(() => required('NOT_SET_ANYWHERE', {}), /NOT_SET_ANYWHERE is not set/);
  });

  it('treats a blank credential as missing', () => {
    assert.throws(() => required('BLANK', { BLANK: '   ' }), /BLANK is not set/);
  });

  it('reads the Pathogenwatch key from the environment', () => {
    assert.equal(pathogenwatchKey(ENV), 'test-key');
  });

  it('gives each Enterobase database its own token', () => {
    assert.equal(enterobaseToken('senterica', ENV), 'test-senterica-token');
    assert.equal(enterobaseToken('ecoli', ENV), 'test-ecoli-token');
  });

  it('refuses an unknown Enterobase database', () => {
    assert.throws(() => enterobaseToken('nope', ENV), /unknown database/);
  });
});

describe('fetchJson', () => {
  it('retries a 503 and succeeds', async () => {
    let attempts = 0;
    const impl = async () => {
      attempts += 1;
      return attempts < 3
        ? { ok: false, status: 503, json: async () => ({}) }
        : { ok: true, status: 200, json: async () => ({ fine: true }) };
    };
    const data = await fetchJson('https://example.test/x', { fetchImpl: impl, backoffMs: 1 });
    assert.deepEqual(data, { fine: true });
    assert.equal(attempts, 3);
  });

  it('does not retry a 401, because a bad token will not fix itself', async () => {
    let attempts = 0;
    const impl = async () => {
      attempts += 1;
      return { ok: false, status: 401, json: async () => ({}) };
    };
    await assert.rejects(() => fetchJson('https://example.test/x', { fetchImpl: impl, backoffMs: 1 }), /HTTP 401/);
    assert.equal(attempts, 1);
  });

  it('retries a network error and reports the last reason when it gives up', async () => {
    let attempts = 0;
    const impl = async () => {
      attempts += 1;
      throw new Error('ECONNRESET');
    };
    await assert.rejects(
      () => fetchJson('https://example.test/x', { fetchImpl: impl, backoffMs: 1, retries: 3 }),
      /failed after 3 attempts: ECONNRESET/,
    );
    assert.equal(attempts, 3);
  });
});

describe('pathogenwatch', () => {
  it('counts without transferring genomes', async () => {
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { meta: { count: 4821 }, genomes: [] } }]);
    const result = await countGenomes('kpneumo', { fetchImpl: impl, env: ENV });
    assert.equal(result.count, 4821);
    assert.equal(impl.calls.length, 1);
    assert.match(impl.calls[0].url, /limit=1/);
  });

  it('sends no project filter, because the API ignores one', async () => {
    // folders: [2], projectId: 2 and project: "Archive" all came back with the
    // same 148,535 rows for organism 573, so a filter in the body would only
    // tell the next reader something untrue.
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { meta: { count: 1 }, genomes: [] } }]);
    await countGenomes('kpneumo', { fetchImpl: impl, env: ENV });
    assert.deepEqual(JSON.parse(impl.calls[0].body), { organismId: '573' });
  });

  it('sends no folder filter for an organism that has no folder split', async () => {
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { meta: { count: 1 }, genomes: [] } }]);
    await countGenomes('styphi', { fetchImpl: impl, env: ENV });
    assert.deepEqual(JSON.parse(impl.calls[0].body), { organismId: '90370' });
  });

  it('sends the API key as a header', async () => {
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { meta: { count: 1 }, genomes: [] } }]);
    await countGenomes('ngono', { fetchImpl: impl, env: ENV });
    assert.equal(impl.calls[0].headers['X-API-Key'], 'test-key');
  });

  it('refuses an organism Pathogenwatch does not serve', async () => {
    await assert.rejects(
      () => countGenomes('senterica', { fetchImpl: fakeFetch([]), env: ENV }),
      /not downloaded from Pathogenwatch/,
    );
  });

  it('complains when the response carries no count rather than reporting zero', async () => {
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { genomes: [] } }]);
    await assert.rejects(() => countGenomes('styphi', { fetchImpl: impl, env: ENV }), /no meta\.count/);
  });

  it('follows the search cursor to the end', async () => {
    const pages = [
      { meta: { count: 5, endCursor: 'c1' }, genomes: [{ uuid: 'a' }, { uuid: 'b' }] },
      { meta: { count: 5, endCursor: 'c2' }, genomes: [{ uuid: 'c' }, { uuid: 'd' }] },
      { meta: { count: 5, endCursor: null }, genomes: [{ uuid: 'e' }] },
    ];
    let page = 0;
    const impl = fakeFetch([{ match: /search\/genomes/, reply: () => pages[page++] }]);
    const uuids = await fetchGenomeIds('styphi', { fetchImpl: impl, env: ENV });
    assert.deepEqual(uuids, ['a', 'b', 'c', 'd', 'e']);
  });

  it('fails rather than paging forever when the cursor stops advancing', async () => {
    const impl = fakeFetch([
      { match: /search\/genomes/, reply: { meta: { count: 99, endCursor: 'stuck' }, genomes: [{ uuid: 'a' }] } },
    ]);
    await assert.rejects(() => fetchGenomeIds('styphi', { fetchImpl: impl, env: ENV }), /repeated cursor/);
  });

  it('stops when a page comes back empty, even with a cursor still set', async () => {
    const pages = [
      { meta: { count: 99, endCursor: 'c1' }, genomes: [{ uuid: 'a' }] },
      { meta: { count: 99, endCursor: 'c2' }, genomes: [] },
    ];
    let page = 0;
    const impl = fakeFetch([{ match: /search\/genomes/, reply: () => pages[page++] }]);
    const uuids = await fetchGenomeIds('styphi', { fetchImpl: impl, env: ENV });
    assert.deepEqual(uuids, ['a']);
  });
});

describe('passedQc', () => {
  it('accepts the boolean the details endpoint returns', () => {
    assert.equal(passedQc({ details: { qc: true } }), true);
    assert.equal(passedQc({ details: { qc: false } }), false);
  });

  it('accepts the Passed/Failed string from the report', () => {
    assert.equal(passedQc({ details: {}, report: { qc: 'Passed' } }), true);
    assert.equal(passedQc({ details: {}, report: { qc: 'Failed' } }), false);
  });

  it('treats an unknown QC state as not passing', () => {
    // A shape change upstream should make genomes go missing, which somebody
    // notices, rather than let failed-QC genomes through, which nobody does.
    assert.equal(passedQc({ details: {}, report: {} }), false);
    assert.equal(passedQc({}), false);
  });
});

describe('enterobase', () => {
  it('authenticates with the token as the Basic username', async () => {
    const impl = fakeFetch([{ match: /straindata/, reply: { straindata: {} } }]);
    await countStrains('senterica', { fetchImpl: impl, env: ENV });
    const expected = `Basic ${Buffer.from('test-senterica-token:').toString('base64')}`;
    assert.equal(impl.calls[0].headers.Authorization, expected);
  });

  it('reports no count rather than a zero when the API gives no total', async () => {
    const impl = fakeFetch([{ match: /straindata/, reply: { straindata: { b1: {} } } }]);
    const result = await countStrains('senterica', { fetchImpl: impl, env: ENV });
    assert.equal(result.count, null);
    assert.match(result.reason, /no total/);
  });

  it('counts the filtered query from total____records', async () => {
    // v3_0 counts the query as sent. Measured on 14 December 2026: senterica
    // answers 847,529 unfiltered and 828,976 for assembly_status=Assembled,
    // and paging a narrow filter to the end agreed with the figure exactly.
    const impl = fakeFetch([
      { match: /straindata/, reply: { straindata: { b1: {} }, links: { records: 1, total____records: 828_976 } } },
    ]);
    const result = await countStrains('senterica', { fetchImpl: impl, env: ENV });
    assert.equal(result.count, 828_976);
    assert.equal(result.reason, null);
  });

  it('uses paging.total when a database answers with one instead', async () => {
    // Assumed shape: no Enterobase response with this key has been observed.
    const impl = fakeFetch([{ match: /straindata/, reply: { straindata: {}, links: { paging: { total: 312_004 } } } }]);
    const result = await countStrains('senterica', { fetchImpl: impl, env: ENV });
    assert.equal(result.count, 312_004);
    assert.equal(result.reason, null);
  });

  it('follows paging links and keeps the barcode on each row', async () => {
    const impl = fakeFetch([
      { match: /offset=2/, reply: { straindata: { SAL003: { Country: 'Nigeria' } } } },
      {
        match: /straindata\?/,
        reply: {
          straindata: { SAL001: { Country: 'Kenya' }, SAL002: { Country: 'Malawi' } },
          links: { paging: { next: 'https://enterobase.warwick.ac.uk/api/v3_0/senterica/straindata?offset=2' } },
        },
      },
    ]);
    const { rows, report } = await fetchStrainData('senterica', { fetchImpl: impl, env: ENV });
    assert.equal(rows.length, 3);
    assert.deepEqual(
      rows.map(r => r._barcode),
      ['SAL001', 'SAL002', 'SAL003'],
    );
    assert.equal(rows[0].Country, 'Kenya');
    assert.equal(report.pages, 2);
  });

  it('fails rather than paging forever when the next link repeats', async () => {
    // What the first version of this test accidentally did to the client:
    // a next link pointing back at a page already fetched, which paged until
    // the process ran out of memory.
    const impl = fakeFetch([
      {
        match: /straindata/,
        reply: {
          straindata: { A: {} },
          links: {
            paging: {
              next: 'https://enterobase.warwick.ac.uk/api/v3_0/senterica/straindata?assembly_status=Assembled&limit=5000',
            },
          },
        },
      },
    ]);
    await assert.rejects(() => fetchStrainData('senterica', { fetchImpl: impl, env: ENV }), /paging repeated/);
  });

  it('fails on the error Enterobase serves with a 200', async () => {
    // Observed on 14 December 2026, when every v2.0 route had become a 404 and
    // the tokens were being refused: straindata answers a rejected token with
    // HTTP 200 and a bare JSON string. Taken at face value that reads as an
    // empty database, so both entry points have to refuse it.
    const message = 'Invalid token, please confirm your token from https://enterobase.warwick.ac.uk/';
    const impl = fakeFetch([{ match: /straindata/, reply: message }]);
    await assert.rejects(
      () => fetchStrainData('senterica', { fetchImpl: impl, env: ENV }),
      /answered with a message instead of strains: Invalid token/,
    );
    const counting = fakeFetch([{ match: /straindata/, reply: message }]);
    await assert.rejects(
      () => countStrains('senterica', { fetchImpl: counting, env: ENV }),
      /answered with a message instead of strains: Invalid token/,
    );
  });

  it('stops at maxRecords and says it was truncated', async () => {
    const impl = fakeFetch([
      {
        match: /straindata/,
        reply: {
          straindata: { A: {}, B: {}, C: {} },
          links: { paging: { next: 'https://enterobase.warwick.ac.uk/api/v3_0/senterica/straindata?offset=3' } },
        },
      },
    ]);
    const { rows, report } = await fetchStrainData('senterica', { fetchImpl: impl, env: ENV, maxRecords: 2 });
    assert.equal(rows.length, 3);
    assert.equal(report.truncated, true);
  });
});

describe('databaseFor', () => {
  it('maps every Enterobase collection to its database', () => {
    assert.equal(databaseFor('senterica'), 'senterica');
    assert.equal(databaseFor('sentericaints'), 'senterica');
    assert.equal(databaseFor('ecoli'), 'ecoli');
    assert.equal(databaseFor('decoli'), 'ecoli');
    assert.equal(databaseFor('shige'), 'ecoli');
  });

  it('refuses a Pathogenwatch collection', () => {
    assert.throws(() => databaseFor('kpneumo'), /not an Enterobase collection/);
  });
});

describe('countUpstream', () => {
  it('marks a Pathogenwatch count as comparable to one collection', async () => {
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { meta: { count: 900 } } }]);
    const check = await countUpstream('styphi', { fetchImpl: impl, env: ENV });
    assert.equal(check.scope, 'collection');
    assert.deepEqual(check.covers, ['styphi']);
    assert.equal(check.upstreamCount, 900);
    assert.equal(check.approximate, false);
  });

  it('flags the K. pneumoniae count as an over-estimate, because QC runs later', async () => {
    const impl = fakeFetch([{ match: /search\/genomes/, reply: { meta: { count: 4821 } } }]);
    const check = await countUpstream('kpneumo', { fetchImpl: impl, env: ENV });
    assert.equal(check.approximate, true);
    assert.match(check.note, /failed-QC/);
  });

  it('marks an Enterobase count as covering the whole database', async () => {
    const impl = fakeFetch([{ match: /straindata/, reply: { straindata: {}, links: { paging: { total: 50 } } } }]);
    const check = await countUpstream('sentericaints', { fetchImpl: impl, env: ENV });
    assert.equal(check.scope, 'database');
    assert.equal(check.database, 'senterica');
    assert.deepEqual(check.covers, ['senterica', 'sentericaints', 'sentericaparatyphia']);
    // Not a figure to subtract a single collection's live total from.
    assert.equal(check.approximate, true);
  });

  it('refuses an organism nobody downloads', async () => {
    await assert.rejects(() => countUpstream('unr', { fetchImpl: fakeFetch([]), env: ENV }), /unknown organism/);
  });
});

describe('download', () => {
  it('drops failed-QC genomes for K. pneumoniae and counts them', async () => {
    const impl = fakeFetch([
      {
        match: /search\/genomes/,
        reply: { meta: { count: 3, endCursor: null }, genomes: [{ uuid: 'a' }, { uuid: 'b' }, { uuid: 'c' }] },
      },
      { match: /genomes\/details\?id=b/, reply: { qc: false } },
      { match: /genomes\/details/, reply: { qc: true } },
      { match: /genomes\/report/, reply: {} },
    ]);
    const { rows, report } = await download('kpneumo', { fetchImpl: impl, env: ENV });
    assert.equal(rows.length, 2);
    assert.equal(report.failedQc, 1);
    assert.deepEqual(report.filters, ['project: Always-on', 'QC: Passed']);
  });

  it('keeps every genome for an organism with no QC rule', async () => {
    const impl = fakeFetch([
      {
        match: /search\/genomes/,
        reply: { meta: { count: 2, endCursor: null }, genomes: [{ uuid: 'a' }, { uuid: 'b' }] },
      },
      { match: /genomes\/details/, reply: { qc: false } },
      { match: /genomes\/report/, reply: {} },
    ]);
    const { rows, report } = await download('styphi', { fetchImpl: impl, env: ENV });
    assert.equal(rows.length, 2);
    assert.equal(report.failedQc, 0);
  });

  it('downloads an Enterobase database once for every collection it feeds', async () => {
    const impl = fakeFetch([{ match: /straindata/, reply: { straindata: { A: {}, B: {} } } }]);
    const { rows, report } = await download('shige', { fetchImpl: impl, env: ENV });
    assert.equal(rows.length, 2);
    assert.equal(report.database, 'ecoli');
    assert.deepEqual(report.covers, ['ecoli', 'decoli', 'shige']);
  });
});

describe('downloading at the scale the live APIs actually serve', () => {
  // These cover what a run against the real endpoints showed on 8 December
  // 2026, after the clients had only ever been driven by fakes.

  it('follows the next link over https when Enterobase answers with http', async () => {
    // Enterobase builds its paging links with an http scheme. That URL 301s to
    // https, and fetch drops the Authorization header across the origin
    // change, so the redirected request comes back with no strains. Followed
    // verbatim, a download stops after one page and calls itself finished.
    const impl = fakeFetch([
      { match: /^http:\/\//, reply: () => assert.fail('an http link was followed verbatim') },
      { match: /offset=2/, reply: { straindata: { SAL003: {} } } },
      {
        match: /straindata\?/,
        reply: {
          straindata: { SAL001: {}, SAL002: {} },
          links: { paging: { next: 'http://enterobase.warwick.ac.uk/api/v3_0/senterica/straindata?offset=2' } },
        },
      },
    ]);
    const { rows } = await fetchStrainData('senterica', { fetchImpl: impl, env: ENV });
    assert.equal(rows.length, 3);
  });

  it('hands Enterobase pages over as they arrive instead of holding them', async () => {
    const seen = [];
    const impl = fakeFetch([
      { match: /offset=2/, reply: { straindata: { SAL003: {} } } },
      {
        match: /straindata\?/,
        reply: {
          straindata: { SAL001: {}, SAL002: {} },
          links: { paging: { next: 'https://enterobase.warwick.ac.uk/api/v3_0/senterica/straindata?offset=2' } },
        },
      },
    ]);
    const { rows, report } = await fetchStrainData('senterica', {
      fetchImpl: impl,
      env: ENV,
      onBatch: (batch, meta) => seen.push({ count: batch.length, next: meta.next }),
    });
    assert.deepEqual(
      seen.map(page => page.count),
      [2, 1],
    );
    // The next link travels with the page, so a caller can checkpoint the two
    // together and resume exactly where it stopped.
    assert.match(seen[0].next, /offset=2/);
    assert.equal(seen[1].next, null);
    assert.equal(rows.length, 0, 'streaming must not also accumulate');
    assert.equal(report.fetched, 3);
  });

  it('resumes an Enterobase download from a checkpointed link', async () => {
    const impl = fakeFetch([{ match: /offset=250000/, reply: { straindata: { SAL250001: {} } } }]);
    const { rows } = await fetchStrainData('senterica', {
      fetchImpl: impl,
      env: ENV,
      startUrl: 'https://enterobase.warwick.ac.uk/api/v3_0/senterica/straindata?offset=250000',
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]._barcode, 'SAL250001');
  });

  it('reads the report into data rather than storing its markup', async () => {
    // The details endpoint carries none of this. Measured on a real report,
    // the markup is 64,108 bytes and what comes out of it is 2,816 — keeping
    // the subsections and the library versions, so no repeated key is lost.
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: true } },
      {
        match: /genomes\/report/,
        reply: {
          name: 'g1',
          reportAST: [
            {
              type: 'element',
              tagName: 'section',
              properties: { dataLabel: 'Typing' },
              children: [
                {
                  type: 'element',
                  tagName: 'dl',
                  children: [
                    {
                      type: 'element',
                      tagName: 'div',
                      children: [
                        { type: 'element', tagName: 'dt', children: [{ type: 'text', value: 'LIN code' }] },
                        { type: 'element', tagName: 'dd', children: [{ type: 'text', value: '0_0_197_0' }] },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ]);
    const { genomes } = await fetchGenomes('saureus', { fetchImpl: impl, env: ENV, uuids: ['a'] });
    assert.deepEqual(genomes[0].report, { Typing: { pairs: [['LIN code', '0_0_197_0']] } });
    assert.equal(impl.calls.length, 2, 'details and report');
  });

  it('skips the report when a caller says not to', async () => {
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: true } },
      { match: /genomes\/report/, reply: () => assert.fail('the report was fetched after being turned off') },
    ]);
    const { genomes } = await fetchGenomes('saureus', {
      fetchImpl: impl,
      env: ENV,
      uuids: ['a'],
      withReport: false,
    });
    assert.equal(genomes[0].report, null);
    assert.equal(passedQc(genomes[0]), true, 'QC reads from details either way');
  });

  it('hands Pathogenwatch genomes over in batches instead of holding them', async () => {
    const seen = [];
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: true } },
      { match: /genomes\/report/, reply: {} },
    ]);
    const { genomes, report } = await fetchGenomes('saureus', {
      fetchImpl: impl,
      env: ENV,
      uuids: ['a', 'b', 'c'],
      concurrency: 2,
      onBatch: batch => seen.push(batch.map(genome => genome.uuid)),
    });
    assert.deepEqual(seen, [['a', 'b'], ['c']]);
    assert.equal(genomes.length, 0, 'streaming must not also accumulate');
    assert.equal(report.fetched, 3);
  });
});

describe('which Pathogenwatch project AMRnet publishes', () => {
  // Measured on 8 December 2026 by comparing every search row with the live
  // collections. Always-on is what AMRnet publishes, and the curators' totals
  // after QC are 95,595 kpneumo, 98,988 saureus and 81,196 strepneumo. The
  // live collections match Archive instead — exactly for saureus and
  // strepneumo, to within one genome for kpneumo — because Archive is the
  // snapshot they were last built from.

  it('tallies the projects a search spans and filters none of them', async () => {
    // Downloading keeps every project: the genomes AMRnet does not publish yet
    // are exactly the ones a curator needs counted as new.
    const impl = fakeFetch([
      {
        match: /search\/genomes/,
        reply: {
          meta: { count: 3, endCursor: null },
          genomes: [
            { uuid: 'alwayson', projectId: 1, project: 'Always-on' },
            { uuid: 'archive', projectId: 2, project: 'Archive' },
            { uuid: 'other', projectId: 6521, project: 'Unnamed project' },
          ],
        },
      },
    ]);
    const { summaries, report } = await fetchGenomeSummaries('kpneumo', { fetchImpl: impl, env: ENV });
    assert.equal(summaries.length, 3);
    assert.equal(report.listed, 3);
    assert.deepEqual(report.projects, { '1:Always-on': 1, '2:Archive': 1, '6521:Unnamed project': 1 });
    assert.equal(report.publishes, 'project: Always-on');
  });

  it("carries each genome's project through the download", async () => {
    // The details endpoint does not report the project, so without this a
    // later stage cannot tell an Always-on genome from an Archive one.
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: true } },
      { match: /genomes\/report/, reply: { reportAST: [] } },
    ]);
    const { genomes } = await fetchGenomes('kpneumo', {
      fetchImpl: impl,
      env: ENV,
      summaries: [{ uuid: 'a', projectId: 1, project: 'Always-on' }],
    });
    assert.equal(genomes[0].projectId, 1);
    assert.equal(genomes[0].project, 'Always-on');
  });

  it('publishes only Always-on, counting what it leaves out', async () => {
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: true } },
      { match: /genomes\/report/, reply: { reportAST: [] } },
    ]);
    const { rows, report } = await download('saureus', {
      fetchImpl: impl,
      env: ENV,
      summaries: [
        { uuid: 'alwayson', projectId: 1, project: 'Always-on' },
        { uuid: 'archive', projectId: 2, project: 'Archive' },
      ],
    });
    assert.deepEqual(
      rows.map(row => row.uuid),
      ['alwayson'],
    );
    assert.equal(report.otherProject, 1);
    assert.deepEqual(report.filters, ['project: Always-on', 'QC: Passed']);
  });

  it('drops failed QC for saureus and strepneumo too, not only kpneumo', async () => {
    // The curators' expected totals are figures after QC, two to five per cent
    // below the Always-on counts. Only kpneumo used to be filtered.
    for (const organism of ['saureus', 'strepneumo']) {
      const impl = fakeFetch([
        { match: /genomes\/details\?id=good/, reply: { qc: true } },
        { match: /genomes\/details\?id=bad/, reply: { qc: false } },
        { match: /genomes\/report/, reply: { reportAST: [] } },
      ]);
      const { rows, report } = await download(organism, {
        fetchImpl: impl,
        env: ENV,
        summaries: [
          { uuid: 'good', projectId: 1, project: 'Always-on' },
          { uuid: 'bad', projectId: 1, project: 'Always-on' },
        ],
      });
      assert.deepEqual(
        rows.map(row => row.uuid),
        ['good'],
        organism,
      );
      assert.equal(report.failedQc, 1, organism);
    }
  });

  it('keeps a genome whose project is missing rather than dropping it silently', async () => {
    // A row with no projectId means the search changed shape. Dropping it
    // would take genomes off the dashboard with nothing to explain it.
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: true } },
      { match: /genomes\/report/, reply: { reportAST: [] } },
    ]);
    const { rows, report } = await download('kpneumo', {
      fetchImpl: impl,
      env: ENV,
      summaries: [{ uuid: 'shapeless' }],
    });
    assert.deepEqual(
      rows.map(row => row.uuid),
      ['shapeless'],
    );
    assert.equal(report.otherProject, 0);
  });

  it('filters no project for an organism that has none configured', async () => {
    const impl = fakeFetch([
      { match: /genomes\/details/, reply: { qc: false } },
      { match: /genomes\/report/, reply: { reportAST: [] } },
    ]);
    const { rows, report } = await download('styphi', {
      fetchImpl: impl,
      env: ENV,
      summaries: [
        { uuid: 'a', projectId: 1, project: 'Always-on' },
        { uuid: 'b', projectId: 2, project: 'Archive' },
      ],
    });
    assert.equal(rows.length, 2, 'styphi publishes every project, and its QC is not filtered');
    assert.deepEqual(report.filters, []);
  });
});

describe('readDownload applies what download() never got the chance to', () => {
  // The project filter and the QC drop lived only in download(), which
  // scripts/download-genomes.js does not call: it writes rows.jsonl and
  // scripts/load-dev.js reads it back through readDownload. So neither filter
  // ran, and the 10 December publish put 621 Archive and 2,996 failed-QC
  // S. aureus genomes on the dashboard. These cover the read path.

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'readdownload-'));

  const write = (target, rows) => {
    const dir = path.join(scratch, target);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'rows.jsonl'), rows.map(row => JSON.stringify(row)).join('\n'));
    return scratch;
  };

  const genome = (uuid, projectId, qc = true) => ({
    uuid,
    project: projectId === 1 ? 'Always-on' : 'Archive',
    projectId,
    details: { qc },
  });

  it('drops a genome outside the published project', async () => {
    const dir = write('saureus', [genome('keep', 1), genome('archive', 2)]);
    const { rows, dropped } = await readDownload('saureus', { dir });
    assert.deepEqual(
      rows.map(row => row.uuid),
      ['keep'],
    );
    assert.equal(dropped.otherProject, 1);
    assert.equal(dropped.failedQc, 0);
  });

  it('drops a genome that failed upstream QC', async () => {
    const dir = write('strepneumo', [genome('keep', 1), genome('failed', 1, false)]);
    const { rows, dropped } = await readDownload('strepneumo', { dir });
    assert.deepEqual(
      rows.map(row => row.uuid),
      ['keep'],
    );
    assert.equal(dropped.failedQc, 1);
  });

  it('keeps a genome whose project is missing rather than dropping it silently', async () => {
    // Same decision download() makes: a row with no projectId means the search
    // changed shape, and dropping it would take genomes off the dashboard with
    // nothing to explain it.
    const dir = write('kpneumo', [{ uuid: 'shapeless', details: { qc: true } }]);
    const { rows, dropped } = await readDownload('kpneumo', { dir });
    assert.deepEqual(
      rows.map(row => row.uuid),
      ['shapeless'],
    );
    assert.equal(dropped.otherProject, 0);
  });

  it('leaves an organism with no project filter and no QC rule alone', async () => {
    const dir = write('styphi', [genome('a', 1), genome('b', 2), genome('c', 1, false)]);
    const { rows } = await readDownload('styphi', { dir });
    assert.equal(rows.length, 3, 'styphi publishes every project, and its QC is not filtered');
  });

  it('returns everything when the caller asks for it unfiltered', async () => {
    // Counting what upstream holds needs the lot, which is why the artifact
    // keeps it.
    const dir = write('saureus', [genome('keep', 1), genome('archive', 2), genome('failed', 1, false)]);
    const { rows, dropped } = await readDownload('saureus', { dir, unfiltered: true });
    assert.equal(rows.length, 3);
    assert.deepEqual(dropped, { otherProject: 0, failedQc: 0 });
  });

  it('counts the limit in publishable rows, not rows read', async () => {
    const dir = write('saureus', [genome('archive', 2), genome('one', 1), genome('two', 1)]);
    const { rows } = await readDownload('saureus', { dir, limit: 2 });
    assert.deepEqual(
      rows.map(row => row.uuid),
      ['one', 'two'],
    );
  });
});

describe('attachSideData, which the artifact builder used to skip entirely', () => {
  // HierCC, the Pathovar, the AMR calls and the O/H antigens all live apart
  // from the strain record, and the joins that attach them sat inside
  // readDownload. scripts/etl-run.js builds its artifact from download()
  // instead, so for it none of them ever ran: the ecoli artifact of
  // 17 December 2026 carried no Pathovar, and decoli — which selects on the
  // Pathovar — came out with zero rows out of 489,016 downloaded. These cover
  // the shared join, so that path cannot go quiet again.

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sidedata-'));

  const side = (target, files) => {
    const dir = path.join(scratch, target);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
    return scratch;
  };

  const strain = barcode => ({ strain_barcode: barcode, sts: [{ scheme_name: 'cgMLST', st_id: 7 }] });

  it('says nothing is attachable for a Pathogenwatch collection', async () => {
    const attached = await attachSideData('kpneumo', [{ uuid: 'a' }], { dir: scratch });
    assert.deepEqual(attached, { clustered: null, pathovar: null, amr: null, antigens: null });
  });

  it('reports no clustering, and nothing else, when hiercc.jsonl is absent', async () => {
    const dir = side('ecoli', { 'pathovar.jsonl': '' });
    const messages = [];
    const attached = await attachSideData('ecoli', [strain('ESC_AA0001AA')], {
      dir,
      onProgress: message => messages.push(message),
    });
    assert.equal(attached.clustered, 0);
    assert.equal(attached.pathovar, null);
    assert.ok(messages.some(message => message.includes('no hiercc.jsonl')));
  });

  it('puts the Pathovar on the strain it belongs to', async () => {
    const dir = side('ecoli', {
      'hiercc.jsonl': `${JSON.stringify({ st: 7, levels: { HC400: '11429' }, linCode: '' })}\n`,
      'pathovar.jsonl': `${JSON.stringify({ barcode: 'ESC_AA0001AA', pathovar: 'E. coli - STEC' })}\n`,
    });
    const rows = [strain('ESC_AA0001AA'), strain('ESC_AA0002AA')];
    const attached = await attachSideData('ecoli', rows, { dir });

    assert.equal(attached.clustered, 2);
    assert.equal(attached.pathovar, 1);
    assert.equal(rows[0].pathovar, 'E. coli - STEC');
    assert.equal('pathovar' in rows[1], false);
  });
});
