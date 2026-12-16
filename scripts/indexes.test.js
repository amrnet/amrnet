import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DASHBOARD_INDEXES,
  LOOKUP_INDEXES,
  TARGETS,
  createIndexes,
  ensureIndexes,
  hostMatches,
  parseArgs,
  readServerHost,
  renamedIndexes,
  sameKey,
} from './indexes.js';

/** Minimal stand-in for a mongodb Collection. */
class FakeCollection {
  constructor(indexes = [], { listError = null, failOn = null } = {}) {
    this.indexes = indexes.map(index => ({ ...index }));
    this.listError = listError;
    this.failOn = failOn;
    this.dropped = [];
  }

  listIndexes() {
    return {
      toArray: async () => {
        if (this.listError) throw this.listError;
        return this.indexes.map(index => ({ ...index }));
      },
    };
  }

  async dropIndex(name) {
    const at = this.indexes.findIndex(index => index.name === name);
    if (at === -1) throw Object.assign(new Error(`index not found with name [${name}]`), { code: 27 });
    this.indexes.splice(at, 1);
    this.dropped.push(name);
  }

  async createIndex(key, { name }) {
    if (name === this.failOn) throw new Error(`createIndex refused for ${name}`);
    const clash = this.indexes.find(index => index.name !== name && sameKey(index.key, key));
    // What MongoDB does, and the reason the script used to abort.
    if (clash) throw new Error(`Index already exists with a different name: ${clash.name}`);
    if (!this.indexes.some(index => index.name === name)) this.indexes.push({ name, key });
    return name;
  }

  get names() {
    return this.indexes.map(index => index.name).sort();
  }
}

const dashboardWithLegacyNames = () =>
  new FakeCollection([
    { name: '_id_', key: { _id: 1 } },
    { name: 'COUNTRY_ONLY_1', key: { COUNTRY_ONLY: 1 } },
    { name: 'DATE_1', key: { DATE: 1 } },
    { name: 'dashboard view_1_DATE_1', key: { 'dashboard view': 1, DATE: 1 } },
  ]);

const expectedDashboardNames = ['_id_', ...DASHBOARD_INDEXES.map(spec => spec.name)].sort();

describe('sameKey', () => {
  it('matches identical keys', () => {
    assert.equal(sameKey({ COUNTRY_ONLY: 1 }, { COUNTRY_ONLY: 1 }), true);
  });

  it('treats field order as significant', () => {
    assert.equal(sameKey({ 'dashboard view': 1, DATE: 1 }, { DATE: 1, 'dashboard view': 1 }), false);
  });

  it('distinguishes direction and extra fields', () => {
    assert.equal(sameKey({ DATE: 1 }, { DATE: -1 }), false);
    assert.equal(sameKey({ DATE: 1 }, { DATE: 1, GENOTYPE: 1 }), false);
  });

  it('compares non-numeric index types by value', () => {
    assert.equal(sameKey({ NAME: 'text' }, { NAME: 'text' }), true);
    assert.equal(sameKey({ NAME: 'text' }, { NAME: 1 }), false);
  });
});

describe('renamedIndexes', () => {
  const existing = dashboardWithLegacyNames().indexes;

  it("finds production's legacy names for the keys the script wants", () => {
    const byName = Object.fromEntries(DASHBOARD_INDEXES.map(spec => [spec.name, spec]));
    assert.deepEqual(renamedIndexes(existing, byName.country_only_1), ['COUNTRY_ONLY_1']);
    assert.deepEqual(renamedIndexes(existing, byName.date_1), ['DATE_1']);
    assert.deepEqual(renamedIndexes(existing, byName.dash_date), ['dashboard view_1_DATE_1']);
  });

  it('ignores _id_ and indexes already under the expected name', () => {
    assert.deepEqual(renamedIndexes(existing, { name: 'id_like', key: { _id: 1 } }), []);
    assert.deepEqual(renamedIndexes(existing, { name: 'DATE_1', key: { DATE: 1 } }), []);
  });

  it('reports nothing for a key no existing index holds', () => {
    assert.deepEqual(renamedIndexes(existing, { name: 'genotype_1', key: { GENOTYPE: 1 } }), []);
  });
});

describe('ensureIndexes', () => {
  it('drops a legacy name and recreates the index under the expected one', async () => {
    const coll = dashboardWithLegacyNames();

    const result = await ensureIndexes(coll, DASHBOARD_INDEXES);

    assert.deepEqual(result.failed, []);
    assert.deepEqual(coll.dropped.sort(), ['COUNTRY_ONLY_1', 'DATE_1', 'dashboard view_1_DATE_1']);
    assert.deepEqual(coll.names, expectedDashboardNames);
  });

  it('is a no-op on a second run', async () => {
    const coll = dashboardWithLegacyNames();
    await ensureIndexes(coll, DASHBOARD_INDEXES);
    coll.dropped.length = 0;

    const result = await ensureIndexes(coll, DASHBOARD_INDEXES);

    assert.deepEqual(result.failed, []);
    assert.deepEqual(coll.dropped, []);
    assert.deepEqual(coll.names, expectedDashboardNames);
  });

  it('creates everything on an empty collection', async () => {
    const coll = new FakeCollection([{ name: '_id_', key: { _id: 1 } }]);

    const result = await ensureIndexes(coll, DASHBOARD_INDEXES);

    assert.deepEqual(
      result.created,
      DASHBOARD_INDEXES.map(spec => spec.name),
    );
    assert.deepEqual(coll.dropped, []);
  });

  it('treats a missing namespace as nothing to reconcile', async () => {
    const coll = new FakeCollection([], { listError: Object.assign(new Error('ns does not exist'), { code: 26 }) });

    const result = await ensureIndexes(coll, LOOKUP_INDEXES);

    assert.deepEqual(result.failed, []);
    assert.deepEqual(result.created, ['name_1_lookup']);
  });

  it('records a failing index without giving up on the rest', async () => {
    const coll = new FakeCollection([{ name: '_id_', key: { _id: 1 } }], { failOn: 'dash_date' });

    const result = await ensureIndexes(coll, DASHBOARD_INDEXES);

    assert.deepEqual(
      result.failed.map(failure => failure.name),
      ['dash_date'],
    );
    assert.deepEqual(
      result.created,
      DASHBOARD_INDEXES.map(spec => spec.name).filter(name => name !== 'dash_date'),
    );
  });

  it('surfaces a listIndexes failure that is not a missing namespace', async () => {
    const coll = new FakeCollection([], { listError: new Error('not authorized on ecoli') });

    await assert.rejects(() => ensureIndexes(coll, DASHBOARD_INDEXES), /not authorized/);
  });
});

describe('createIndexes', () => {
  const fakeClient = collections => ({
    db: dbName => ({
      collection: collName => {
        const coll = collections[`${dbName}.${collName}`];
        if (!coll) throw new Error(`unexpected namespace ${dbName}.${collName}`);
        if (coll instanceof Error) throw coll;
        return coll;
      },
    }),
  });

  const allTargets = () =>
    Object.fromEntries(
      TARGETS.map(({ db, collection }) => [
        `${db}.${collection}`,
        db === 'ngono' ? dashboardWithLegacyNames() : new FakeCollection([{ name: '_id_', key: { _id: 1 } }]),
      ]),
    );

  it('reconciles every target and reports no failures', async () => {
    const collections = allTargets();

    const failures = await createIndexes(fakeClient(collections), () => {});

    assert.deepEqual(failures, []);
    assert.deepEqual(collections['ngono.amrnetdb_ngono'].names, expectedDashboardNames);
    assert.deepEqual(collections['sentericaints.amrnetdb_ints'].names, ['_id_', 'name_1_lookup']);
  });

  it('keeps going when one collection fails, and reports it', async () => {
    const collections = allTargets();
    collections['decoli.amrnetdb_decoli'] = new Error('connection refused');

    const failures = await createIndexes(fakeClient(collections), () => {});

    assert.deepEqual(failures, [
      { db: 'decoli', collection: 'amrnetdb_decoli', name: '*', error: 'connection refused' },
    ]);
    // Every later target still got its indexes — the old script stopped here.
    assert.deepEqual(collections['senterica.amrnetdb_senterica'].names, expectedDashboardNames);
    assert.deepEqual(collections['ngono.amrnetdb_ngono'].names, expectedDashboardNames);
  });

  it('only asks the iNTS lookup collection for the join-key index', async () => {
    const collections = allTargets();

    await createIndexes(fakeClient(collections), () => {});

    assert.deepEqual(LOOKUP_INDEXES, [{ name: 'name_1_lookup', key: { NAME: 1 } }]);
    assert.deepEqual(collections['sentericaints.amrnetdb_ints'].names, ['_id_', 'name_1_lookup']);
  });
});

describe('parseArgs', () => {
  it('defaults to no host check', () => {
    assert.deepEqual(parseArgs([]), { expectHost: null });
  });

  it('reads --expect-host in both spellings', () => {
    assert.deepEqual(parseArgs(['--expect-host', 'amrnet-db-1']), { expectHost: 'amrnet-db-1' });
    assert.deepEqual(parseArgs(['--expect-host=amrnet-db-1']), { expectHost: 'amrnet-db-1' });
  });

  it('rejects a missing hostname rather than skipping the check', () => {
    assert.throws(() => parseArgs(['--expect-host']), /needs a hostname/);
    assert.throws(() => parseArgs(['--expect-host=']), /needs a hostname/);
  });

  it('rejects an argument it does not know, so a typo cannot disable the check', () => {
    assert.throws(() => parseArgs(['--expect_host', 'amrnet-db-1']), /unknown argument: --expect_host/);
    assert.throws(() => parseArgs(['--dry-run']), /unknown argument: --dry-run/);
  });
});

describe('hostMatches', () => {
  it('matches what serverStatus reports on a standalone', () => {
    assert.equal(hostMatches('amrnet-db-1', 'amrnet-db-1'), true);
  });

  it('matches a bare expected hostname against host:port', () => {
    assert.equal(hostMatches('amrnet-db-1:27017', 'amrnet-db-1'), true);
  });

  it('honours a port when one was asked for', () => {
    assert.equal(hostMatches('amrnet-db-1:27017', 'amrnet-db-1:27017'), true);
    assert.equal(hostMatches('amrnet-db-1', 'amrnet-db-1:27017'), false);
    assert.equal(hostMatches('amrnet-db-1:27018', 'amrnet-db-1:27017'), false);
  });

  it('does not match a different host, including a prefix of it', () => {
    // The tunnel reaching a local mongod instead is the case this guards.
    assert.equal(hostMatches('MAC-G561JX7714', 'amrnet-db-1'), false);
    assert.equal(hostMatches('amrnet-db-10', 'amrnet-db-1'), false);
  });
});

describe('readServerHost', () => {
  const clientRunning = command => ({ db: () => ({ command }) });

  it('returns the host serverStatus reports', async () => {
    const host = await readServerHost(clientRunning(async () => ({ host: 'amrnet-db-1', ok: 1 })));

    assert.equal(host, 'amrnet-db-1');
  });

  it('refuses when the user may not read serverStatus', async () => {
    const unauthorized = Object.assign(new Error('not authorized on admin'), { codeName: 'Unauthorized' });

    await assert.rejects(
      () =>
        readServerHost(
          clientRunning(async () => {
            throw unauthorized;
          }),
        ),
      /could not read serverStatus.*Unauthorized.*clusterMonitor/s,
    );
  });

  it('refuses when serverStatus answers without a host', async () => {
    await assert.rejects(() => readServerHost(clientRunning(async () => ({ ok: 1 }))), /could not read serverStatus/);
  });
});
