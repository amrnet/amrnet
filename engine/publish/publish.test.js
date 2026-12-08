/**
 * Integration tests for publishing and rolling back.
 *
 * These write to real MongoDB databases, so they refuse to run against
 * anything but a local server. Point MONGODB_TEST_URI at a throwaway mongod
 * if the default is not where yours is:
 *
 *     mongod --dbpath /tmp/amrnet-test --port 27018
 *     yarn test
 *
 * The suite skips itself rather than failing when no local mongod is running,
 * so `yarn test` still works on a machine without one.
 */

import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { MongoClient } from 'mongodb';
import { CURATOR_DB } from '../../config/curators.js';
import { collectionFor } from '../../shared/organismCollections.js';
import { archiveName, listReleases, liveRelease, publish, rollback } from './index.js';

const URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27018/?directConnection=true';

// These tests drop collections. Running them against a shared or production
// server would destroy real data, so refuse anything that is not local.
const IS_LOCAL = /^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URI);

const ORGANISM = 'kpneumo';
const { dbName, collectionName } = collectionFor(ORGANISM);

let client = null;
let reachable = false;

/** @returns {object} A row the publisher will accept. */
const genome = (id, overrides = {}) => ({
  amrnet_id: `genome-${id}`,
  NAME: `genome-${id}`,
  COUNTRY_ONLY: 'Kenya',
  DATE: 2024,
  amrnet_dashboard_view: 'Include',
  ...overrides,
});

/** Remove everything these tests create. */
async function wipe() {
  await client.db(dbName).dropDatabase();
  await client.db(CURATOR_DB).collection('releases').deleteMany({ organism: ORGANISM });
}

// Connect at module scope, not in a before() hook. node:test evaluates the
// skip option when it() is *registered*, which happens before any hook runs,
// so a hook-set flag would always read as "unreachable" and silently skip the
// whole suite. Top-level await runs first and is seen by the registrations.
if (IS_LOCAL) {
  try {
    client = new MongoClient(URI, { serverSelectionTimeoutMS: 1500 });
    await client.connect();
    await client.db('admin').command({ ping: 1 });
    reachable = true;
    await wipe();
  } catch {
    reachable = false;
    if (client) await client.close().catch(() => {});
    client = null;
  }
}

after(async () => {
  if (client) {
    await wipe().catch(() => {});
    await client.close().catch(() => {});
  }
});

/** @returns {object} Skip options when there is no local mongod. */
const needsMongo = () => ({
  skip: !IS_LOCAL
    ? `MONGODB_TEST_URI is not local (${URI}); refusing to run destructive tests`
    : !reachable
      ? `no mongod reachable at ${URI}`
      : false,
});

const liveDocs = () => client.db(dbName).collection(collectionName).find().sort({ amrnet_id: 1 }).toArray();

describe('publish', () => {
  it('creates the live collection and records version 1', needsMongo(), async () => {
    await wipe();
    const release = await publish(client, {
      organism: ORGANISM,
      rows: [genome(1), genome(2)],
      publishedBy: 'kat.hol',
    });

    assert.equal(release.version, 1);
    assert.equal(release.genomes, 2);
    assert.equal(release.live, true);
    assert.equal(release.publishedBy, 'kat.hol');
    assert.equal((await liveDocs()).length, 2);
  });

  it('stamps documents and the release with the same version', needsMongo(), async () => {
    await wipe();
    const release = await publish(client, {
      organism: ORGANISM,
      rows: [genome(1), genome(2)],
      publishedBy: 'kat.hol',
      dataVersion: '1.2.0',
      date: new Date(Date.UTC(2026, 11, 8)),
    });

    // The point of the stamp is that a document leads back to its release.
    assert.equal(release.dataVersion, '1.2.0');
    assert.equal(release.amrnetdb_date, '08/12/2026');
    for (const doc of await liveDocs()) {
      assert.equal(doc.amrnet_version, '1.2.0');
      assert.equal(doc.amrnetdb_version, '1.2.0');
      assert.equal(doc.amrnetdb_date, '08/12/2026');
    }
  });

  it('publishes into the collection the API actually reads', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    // Not amrnetdb_kpneumo by coincidence: it comes from the same map the API uses.
    const names = await client.db(dbName).listCollections({}, { nameOnly: true }).toArray();
    assert.ok(names.some(c => c.name === collectionName));
  });

  it('leaves excluded rows out but counts them', needsMongo(), async () => {
    await wipe();
    const release = await publish(client, {
      organism: ORGANISM,
      rows: [genome(1), genome(2, { amrnet_dashboard_view: 'Exclude' })],
      publishedBy: 'kat.hol',
    });
    assert.equal(release.genomes, 1);
    assert.equal(release.excluded, 1);
    assert.equal((await liveDocs()).length, 1);
  });

  it('archives the previous version and makes the new one live', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await publish(client, { organism: ORGANISM, rows: [genome(1), genome(2)], publishedBy: 'kat.hol' });

    assert.equal((await liveDocs()).length, 2);
    const archived = await client.db(dbName).collection(archiveName(collectionName, 1)).countDocuments();
    assert.equal(archived, 1, 'version 1 should still be there to roll back to');

    const releases = await listReleases(client, ORGANISM);
    assert.deepEqual(
      releases.map(r => [r.version, r.live]),
      [
        [2, true],
        [1, false],
      ],
    );
  });

  it('refuses to publish nothing, leaving the live version alone', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await assert.rejects(
      () => publish(client, { organism: ORGANISM, rows: [], publishedBy: 'kat.hol' }),
      /refusing to publish 0 genomes/,
    );
    assert.equal((await liveDocs()).length, 1, 'the old version must survive a refused publish');
    assert.equal((await liveRelease(client, ORGANISM)).version, 1);
  });

  it('keeps the indexes on the live collection across a publish', needsMongo(), async () => {
    // The swap uses $out, which is documented to retain the target's indexes.
    // Worth proving rather than trusting, because losing them would quietly
    // make every dashboard query a collection scan.
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await client.db(dbName).collection(collectionName).createIndex({ COUNTRY_ONLY: 1 }, { name: 'country_idx' });

    await publish(client, { organism: ORGANISM, rows: [genome(1), genome(2)], publishedBy: 'kat.hol' });

    const indexes = await client.db(dbName).collection(collectionName).indexes();
    assert.ok(
      indexes.some(i => i.name === 'country_idx'),
      'the index should survive the swap',
    );
  });

  it('insists on knowing who published', needsMongo(), async () => {
    await assert.rejects(() => publish(client, { organism: ORGANISM, rows: [genome(1)] }), /publishedBy is required/);
  });

  it('refuses an organism it has no collection for', needsMongo(), async () => {
    await assert.rejects(
      () => publish(client, { organism: 'nosuchbug', rows: [genome(1)], publishedBy: 'x' }),
      /unknown organism/,
    );
  });
});

describe('rollback', () => {
  it('restores the data and moves the live marker', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await publish(client, { organism: ORGANISM, rows: [genome(1), genome(2), genome(3)], publishedBy: 'kat.hol' });
    assert.equal((await liveDocs()).length, 3);

    const restored = await rollback(client, { organism: ORGANISM, version: 1 });

    assert.equal(restored.version, 1);
    assert.equal(restored.live, true);
    assert.equal((await liveDocs()).length, 1);
    assert.equal((await liveRelease(client, ORGANISM)).version, 1);
  });

  it('archives what it replaced, so a rollback can be undone', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await publish(client, { organism: ORGANISM, rows: [genome(1), genome(2)], publishedBy: 'kat.hol' });
    await rollback(client, { organism: ORGANISM, version: 1 });

    // v2 is still restorable after rolling back to v1.
    await rollback(client, { organism: ORGANISM, version: 2 });
    assert.equal((await liveDocs()).length, 2);
  });

  it('refuses a version that does not exist, is live, or was pruned', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });

    await assert.rejects(() => rollback(client, { organism: ORGANISM, version: 99 }), /has no version 99/);
    await assert.rejects(() => rollback(client, { organism: ORGANISM, version: 1 }), /already live/);
    await assert.rejects(() => rollback(client, { organism: ORGANISM }), /version number is required/);
  });

  it('reports honestly when the history and the data disagree', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await publish(client, { organism: ORGANISM, rows: [genome(1), genome(2)], publishedBy: 'kat.hol' });

    // Someone drops the archive by hand.
    await client.db(dbName).collection(archiveName(collectionName, 1)).drop();

    await assert.rejects(() => rollback(client, { organism: ORGANISM, version: 1 }), /data is missing/);
    assert.equal((await liveDocs()).length, 2, 'the live version must not be replaced with nothing');

    const [, v1] = await listReleases(client, ORGANISM);
    assert.equal(v1.archived, false, 'and the history should now say it is gone');
  });
});

describe('retention', () => {
  it('keeps two superseded versions and drops the rest', needsMongo(), async () => {
    await wipe();
    for (let v = 1; v <= 5; v += 1) {
      await publish(client, {
        organism: ORGANISM,
        rows: Array.from({ length: v }, (_, i) => genome(i)),
        publishedBy: 'kat.hol',
      });
    }

    const db = client.db(dbName);
    const present = [];
    for (let v = 1; v <= 5; v += 1) {
      const found = await db.listCollections({ name: archiveName(collectionName, v) }, { nameOnly: true }).toArray();
      if (found.length > 0) present.push(v);
    }
    // v5 is live (so unarchived); v4 and v3 are kept; v1 and v2 are dropped.
    assert.deepEqual(present, [3, 4]);
  });

  it('keeps a pruned version in the history, marked unrestorable', needsMongo(), async () => {
    await wipe();
    for (let v = 1; v <= 5; v += 1) {
      await publish(client, {
        organism: ORGANISM,
        rows: Array.from({ length: v }, (_, i) => genome(i)),
        publishedBy: 'kat.hol',
      });
    }

    const releases = await listReleases(client, ORGANISM);
    assert.equal(releases.length, 5, 'the history is not pruned, only the data');
    const byVersion = Object.fromEntries(releases.map(r => [r.version, r.archived]));
    assert.deepEqual(byVersion, { 1: false, 2: false, 3: true, 4: true, 5: true });
  });

  it('never reuses a version number after a rollback', needsMongo(), async () => {
    await wipe();
    await publish(client, { organism: ORGANISM, rows: [genome(1)], publishedBy: 'kat.hol' });
    await publish(client, { organism: ORGANISM, rows: [genome(1), genome(2)], publishedBy: 'kat.hol' });
    await rollback(client, { organism: ORGANISM, version: 1 });

    const next = await publish(client, { organism: ORGANISM, rows: [genome(9)], publishedBy: 'kat.hol' });
    assert.equal(next.version, 3, 'v2 already meant something else');
  });
});
