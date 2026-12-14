import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildArtifact, compareUpstream, MANIFEST_FILE, readManifest, runIdFor } from './index.js';

/** A download stage that returns fixed rows, so the test needs no network. */
function fakeStages({ upstreamCount = 3, approximate = false } = {}) {
  const rawRows = [
    { Name: 'a', 'Collection Year': '2020', Country: 'Kenya' },
    { Name: 'b', 'Collection Year': '2021', Country: 'Nepal' },
    { Name: 'c', 'Collection Year': 'nonsense', Country: '' },
  ];

  return {
    rawRows,
    stages: {
      countUpstream: async () => ({ organism: 'kpneumo', upstreamCount, approximate, scope: 'collection' }),
      download: async () => ({ rows: rawRows, report: { total: rawRows.length, failedQc: 0 } }),
      harmonise: rows => ({
        rows: rows.map((row, i) => ({ ...row, amrnet_dashboard_view: i === 2 ? 'Exclude' : 'Include' })),
        report: { total: 3, included: 2, excluded: 1 },
      }),
      catalogue: rows => ({
        collections: {
          kpneumo: {
            rows,
            included: rows.filter(r => r.amrnet_dashboard_view !== 'Exclude').length,
            excluded: rows.filter(r => r.amrnet_dashboard_view === 'Exclude').length,
          },
        },
        report: { database: 'kpneumo', collections: [] },
      }),
    },
  };
}

/**
 * Read a gzipped NDJSON file back.
 *
 * @param {string} file Path to the file.
 * @returns {object[]} Parsed rows.
 */
function readNdjson(file) {
  const text = gunzipSync(readFileSync(file)).toString('utf8');
  return text
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
}

describe('runIdFor', () => {
  it('sorts chronologically and is safe in a path', () => {
    const id = runIdFor(new Date('2026-12-08T17:30:45.123Z'));
    assert.equal(id, '2026-12-08T173045Z');
    assert.ok(!id.includes(':'));
    assert.ok(runIdFor(new Date('2026-01-01T00:00:00Z')) < id);
  });
});

describe('compareUpstream', () => {
  it('treats a first run as changed', () => {
    const { unchanged, reason } = compareUpstream({ upstreamCount: 10 }, null);
    assert.equal(unchanged, false);
    assert.match(reason, /no previous run/);
  });

  it('reports the movement when the count changed', () => {
    const { unchanged, reason } = compareUpstream({ upstreamCount: 12 }, { upstream: { upstreamCount: 10 } });
    assert.equal(unchanged, false);
    assert.match(reason, /10 to 12/);
  });

  it('is unchanged when the count held still', () => {
    const { unchanged } = compareUpstream({ upstreamCount: 10 }, { upstream: { upstreamCount: 10 } });
    assert.equal(unchanged, true);
  });

  it('says so when the count it matched is only approximate', () => {
    const { unchanged, reason } = compareUpstream(
      { upstreamCount: 10, approximate: true },
      { upstream: { upstreamCount: 10 } },
    );
    assert.equal(unchanged, true);
    assert.match(reason, /approximate/);
  });

  it('looks through a chain of skips to the last real download', () => {
    const real = { upstream: { upstreamCount: 10 } };
    const skip = { skipped: true, comparedAgainst: real };
    const { unchanged } = compareUpstream({ upstreamCount: 10 }, skip);
    assert.equal(unchanged, true);
  });

  it('does not call it unchanged when a count is missing', () => {
    const { unchanged } = compareUpstream({ upstreamCount: null }, { upstream: { upstreamCount: null } });
    assert.equal(unchanged, false);
  });
});

describe('buildArtifact', () => {
  it('writes the raw rows, one file per collection, and a manifest', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-artifact-'));
    try {
      const { rawRows, stages } = fakeStages();
      const manifest = await buildArtifact({ source: 'kpneumo', outDir: dir, runId: 'test-run', stages });

      assert.equal(manifest.schema, 1);
      assert.equal(manifest.source, 'kpneumo');
      assert.equal(manifest.kind, 'pathogenwatch');
      assert.equal(manifest.skipped, false);
      assert.deepEqual(manifest.collections, ['kpneumo']);

      // The raw file holds every genome, including the one harmonisation
      // excluded: that is what makes an exclusion auditable.
      assert.equal(manifest.raw.rows, 3);
      assert.deepEqual(readNdjson(path.join(dir, manifest.raw.file)), rawRows);

      assert.equal(manifest.files.length, 1);
      const [entry] = manifest.files;
      assert.equal(entry.collection, 'kpneumo');
      assert.equal(entry.included, 2);
      assert.equal(entry.excluded, 1);

      const written = await readManifest(path.join(dir, MANIFEST_FILE));
      assert.deepEqual(written, manifest);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('digests the uncompressed lines, so the digest describes the data', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-artifact-'));
    try {
      const { stages } = fakeStages();
      const manifest = await buildArtifact({ source: 'kpneumo', outDir: dir, runId: 'test-run', stages });

      const lines = gunzipSync(await readFile(path.join(dir, manifest.raw.file)));
      assert.equal(createHash('sha256').update(lines).digest('hex'), manifest.raw.sha256);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('stops before downloading when upstream has not moved', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-artifact-'));
    try {
      const { stages } = fakeStages({ upstreamCount: 3 });
      let downloaded = false;
      stages.download = async () => {
        downloaded = true;
        return { rows: [], report: {} };
      };

      const manifest = await buildArtifact({
        source: 'kpneumo',
        outDir: dir,
        runId: 'test-run',
        previous: { upstream: { upstreamCount: 3 } },
        stages,
      });

      assert.equal(downloaded, false);
      assert.equal(manifest.skipped, true);
      assert.match(manifest.skippedBecause, /unchanged at 3/);
      // A skip is still recorded, so the history can tell it from a job that
      // never ran.
      assert.ok(await readManifest(path.join(dir, MANIFEST_FILE)));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('downloads anyway when the unchanged check is turned off', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-artifact-'));
    try {
      const { stages } = fakeStages({ upstreamCount: 3 });
      const manifest = await buildArtifact({
        source: 'kpneumo',
        outDir: dir,
        runId: 'test-run',
        previous: { upstream: { upstreamCount: 3 } },
        skipUnchanged: false,
        stages,
      });

      assert.equal(manifest.skipped, false);
      assert.equal(manifest.raw.rows, 3);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses a collection the catalogue stage did not return', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-artifact-'));
    try {
      const { stages } = fakeStages();
      stages.catalogue = () => ({ collections: { senterica: { rows: [], included: 0, excluded: 0 } }, report: {} });

      await assert.rejects(
        buildArtifact({ source: 'senterica', outDir: dir, runId: 'test-run', stages }),
        /returned nothing for 'sentericaints'/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('needs a source and an outDir', async () => {
    await assert.rejects(buildArtifact({ outDir: '/tmp' }), /a source is required/);
    await assert.rejects(buildArtifact({ source: 'kpneumo' }), /an outDir is required/);
  });
});
