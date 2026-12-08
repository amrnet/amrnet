import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { artifactDir, artifactKey, candidateFor, loadCandidate, pendingFor } from './load.js';
import { buildArtifact, MANIFEST_FILE } from './index.js';

/** Stages that need no network, standing in for a real Enterobase download. */
function stagesFor(rows) {
  return {
    countUpstream: async () => ({ organism: 'ecoli', upstreamCount: rows.length, approximate: true }),
    download: async () => ({ rows, report: { total: rows.length } }),
    harmonise: input => ({
      rows: input.map(row => ({ ...row })),
      report: {
        total: input.length,
        included: input.length - 1,
        excluded: 1,
        exclusions: [{ id: 'no-date', label: 'No collection date', count: 1 }],
      },
    }),
    catalogue: input => ({
      collections: {
        ecoli: { rows: input, included: input.length - 1, excluded: 1 },
        decoli: { rows: input.slice(0, 1), included: 1, excluded: 0 },
        shige: { rows: [], included: 0, excluded: 0 },
      },
      report: { database: 'ecoli', collections: [] },
    }),
  };
}

/**
 * Build a real artifact laid out the way the server reads it.
 *
 * @returns {Promise<{dir: string, manifest: object}>} Artifact directory and manifest.
 */
async function buildInto(source = 'ecoli') {
  const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-load-'));
  const rows = [
    { Name: 'one', amrnet_dashboard_view: 'Include' },
    { Name: 'two', amrnet_dashboard_view: 'Include' },
    { Name: 'three', amrnet_dashboard_view: 'Exclude' },
  ];
  const manifest = await buildArtifact({
    source,
    outDir: path.join(dir, source),
    runId: '2026-12-08T020000Z',
    stages: stagesFor(rows),
  });
  return { dir, manifest };
}

describe('artifactDir', () => {
  it('is null when nothing is configured, which is a normal state', () => {
    assert.equal(artifactDir({}), null);
  });

  it('resolves what is configured', () => {
    assert.equal(artifactDir({ AMRNET_ARTIFACT_DIR: '/srv/artifacts' }), '/srv/artifacts');
  });
});

describe('artifactKey', () => {
  it('points at the raw download the release was built from', () => {
    const key = artifactKey({ source: 'ecoli', runId: '2026-12-08T020000Z', raw: { file: 'raw.ndjson.gz' } });
    assert.equal(key, 'releases/ecoli/2026-12-08T020000Z/raw.ndjson.gz');
  });
});

describe('candidateFor', () => {
  it('finds a collection under the source it was split out of', async () => {
    const { dir } = await buildInto();
    try {
      // shige is curated on its own but arrives inside the ecoli download.
      const candidate = await candidateFor(dir, 'shige');
      assert.equal(candidate.source, 'ecoli');
      assert.equal(candidate.entry.collection, 'shige');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('is null when nothing has been synced', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-load-'));
    try {
      assert.equal(await candidateFor(dir, 'kpneumo'), null);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not offer a skipped run as a candidate', async () => {
    const { dir } = await buildInto();
    try {
      const file = path.join(dir, 'ecoli', MANIFEST_FILE);
      const manifest = JSON.parse(await readFile(file, 'utf8'));
      await writeFile(file, JSON.stringify({ ...manifest, skipped: true }));

      assert.equal(await candidateFor(dir, 'ecoli'), null);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses a manifest written by a version it cannot read', async () => {
    const { dir } = await buildInto();
    try {
      const file = path.join(dir, 'ecoli', MANIFEST_FILE);
      const manifest = JSON.parse(await readFile(file, 'utf8'));
      await writeFile(file, JSON.stringify({ ...manifest, schema: 99 }));

      await assert.rejects(candidateFor(dir, 'ecoli'), /schema 99/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('loadCandidate', () => {
  it('returns the rows and the key of the download they came from', async () => {
    const { dir, manifest } = await buildInto();
    try {
      const release = await loadCandidate(dir, 'ecoli');
      assert.equal(release.source, 'ecoli');
      assert.equal(release.rows.length, 3);
      assert.deepEqual(
        release.rows.map(row => row.Name),
        ['one', 'two', 'three'],
      );
      assert.equal(release.artifact, `releases/ecoli/${manifest.runId}/raw.ndjson.gz`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses rows that do not match the digest', async () => {
    const { dir } = await buildInto();
    try {
      // A plausible corruption: a sync that dropped the last line.
      const file = path.join(dir, 'ecoli', 'ecoli.ndjson.gz');
      await writeFile(file, gzipSync(Buffer.from('{"Name":"one"}\n{"Name":"two"}\n')));

      await assert.rejects(loadCandidate(dir, 'ecoli'), /does not match the manifest/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects rather than hangs on a file that is not gzip at all', async () => {
    const { dir } = await buildInto();
    try {
      await writeFile(path.join(dir, 'ecoli', 'ecoli.ndjson.gz'), 'this is not gzip');
      await assert.rejects(loadCandidate(dir, 'ecoli'));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('catches a manifest and a file that describe different runs', async () => {
    const { dir } = await buildInto();
    try {
      const file = path.join(dir, 'ecoli', MANIFEST_FILE);
      const manifest = JSON.parse(await readFile(file, 'utf8'));
      for (const entry of manifest.files) {
        if (entry.collection === 'ecoli') entry.rows = 99;
      }
      await writeFile(file, JSON.stringify(manifest));

      await assert.rejects(loadCandidate(dir, 'ecoli'), /the manifest says 99/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('says so when there is no candidate', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'amrnet-load-'));
    try {
      await assert.rejects(loadCandidate(dir, 'kpneumo'), /no candidate release/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('pendingFor', () => {
  it('is null when no artifact directory is configured', async () => {
    assert.equal(await pendingFor(null, 'ecoli'), null);
  });

  it('summarises the candidate for the dashboard', async () => {
    const { dir } = await buildInto();
    try {
      const pending = await pendingFor(dir, 'ecoli');
      assert.equal(pending.ready, 2);
      assert.equal(pending.excluded, 1);
      assert.equal(pending.source, 'ecoli');
      assert.equal(pending.runId, '2026-12-08T020000Z');
      assert.deepEqual(pending.exclusions, [{ id: 'no-date', label: 'No collection date', count: 1 }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('stays quiet when the artifact directory is unreadable', async () => {
    // The dashboard must still render: a broken sync is not a reason to fail
    // every card on the page.
    assert.equal(await pendingFor('/definitely/not/here', 'ecoli'), null);
  });
});
