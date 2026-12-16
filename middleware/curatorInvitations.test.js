/**
 * Integration tests for curator invitations.
 *
 * These write to a real MongoDB, so they refuse anything but a local server,
 * and skip rather than fail when no local mongod is running:
 *
 *     mongod --dbpath /tmp/amrnet-test --port 27018
 */

import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { MongoClient } from 'mongodb';
import { hashSetupToken, SETUP_TOKEN_TTL_HOURS } from '../config/curators.js';
import {
  acceptInvitation,
  findInvitation,
  INVITATION_EXPIRED,
  INVITATION_INACTIVE,
  INVITATION_INVALID,
} from './curatorInvitations.js';

const URI = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27018/?directConnection=true';
const IS_LOCAL = /^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URI);

// Its own database, not CURATOR_DB: these tests delete accounts, and a mistyped
// URI pointing at something real must not be able to empty the live one.
const TEST_DB = 'amrnet_invitation_test';

let client = null;
let reachable = false;

const col = () => client.db(TEST_DB).collection('curators');

const needsMongo = () => ({
  skip: !IS_LOCAL
    ? `MONGODB_TEST_URI is not local (${URI}); refusing to run destructive tests`
    : !reachable
      ? `no mongod reachable at ${URI}`
      : false,
});

/**
 * Store an invitation and return the token that opens it.
 *
 * @param {object} [overrides] Fields to change on the stored account.
 * @returns {Promise<string>} The token, as it would appear in a link.
 */
async function invite(overrides = {}) {
  const token = `token-${Math.random().toString(36).slice(2)}`;
  await col().insertOne({
    username: overrides.username || 'someone',
    name: 'Some One',
    email: 'someone@example.org',
    role: 'curator',
    organisms: ['saureus'],
    active: true,
    must_change_password: true,
    password_hash: 'a-hash-nobody-holds',
    setup_token_hash: hashSetupToken(token),
    setup_token_expires_at: new Date(Date.now() + SETUP_TOKEN_TTL_HOURS * 3600 * 1000).toISOString(),
    ...overrides,
  });
  return token;
}

// Connect at module scope, not in a before() hook. node:test evaluates the
// skip option when it() is *registered*, which happens before any hook runs, so
// a hook-set flag always reads as "unreachable" and silently skips the whole
// suite — which is exactly what it did until this was moved up here. Top-level
// await runs first and is seen by the registrations.
if (IS_LOCAL) {
  try {
    client = new MongoClient(URI, { serverSelectionTimeoutMS: 1500 });
    await client.connect();
    await client.db(TEST_DB).command({ ping: 1 });
    reachable = true;
  } catch {
    reachable = false;
    if (client) await client.close().catch(() => {});
    client = null;
  }
}

after(async () => {
  if (client) {
    await client
      .db(TEST_DB)
      .dropDatabase()
      .catch(() => {});
    await client.close().catch(() => {});
  }
});

describe('findInvitation', () => {
  it('finds the account an unexpired link belongs to', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite({ username: 'ncouto' });
    const { curator, reason } = await findInvitation(col(), token);
    assert.equal(reason, null);
    assert.equal(curator.username, 'ncouto');
  });

  it('stores the hash and not the token, so the database cannot claim an account', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite();
    const stored = await col().findOne({});
    assert.equal(stored.setup_token_hash, hashSetupToken(token));
    // The token itself appears nowhere in the record.
    assert.ok(!JSON.stringify(stored).includes(token));
  });

  it('refuses a token nobody was given', needsMongo(), async () => {
    await col().deleteMany({});
    await invite();
    const { curator, reason } = await findInvitation(col(), 'not-a-real-token');
    assert.equal(curator, null);
    assert.equal(reason, INVITATION_INVALID);
  });

  it('refuses an empty token without going to the database', needsMongo(), async () => {
    const { curator, reason } = await findInvitation(col(), '');
    assert.equal(curator, null);
    assert.equal(reason, INVITATION_INVALID);
  });

  it('refuses an expired link', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite({ setup_token_expires_at: new Date(Date.now() - 1000).toISOString() });
    const { curator, reason } = await findInvitation(col(), token);
    assert.equal(curator, null);
    assert.equal(reason, INVITATION_EXPIRED);
  });

  it('refuses a link with no expiry at all', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite({ setup_token_expires_at: null });
    const { reason } = await findInvitation(col(), token);
    assert.equal(reason, INVITATION_EXPIRED);
  });

  it('refuses a deactivated account', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite({ active: false });
    const { curator, reason } = await findInvitation(col(), token);
    assert.equal(curator, null);
    assert.equal(reason, INVITATION_INACTIVE);
  });
});

describe('acceptInvitation', () => {
  it('stores the password and clears the flag that blocks the dashboard', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite();
    const { curator } = await findInvitation(col(), token);

    assert.equal(await acceptInvitation(col(), curator, 'the-new-hash'), true);

    const after = await col().findOne({ _id: curator._id });
    assert.equal(after.password_hash, 'the-new-hash');
    assert.equal(after.must_change_password, false);
    assert.ok(after.password_changed_at);
  });

  it('spends the link, so it cannot be used twice', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite();
    const { curator } = await findInvitation(col(), token);

    assert.equal(await acceptInvitation(col(), curator, 'first-hash'), true);
    // The same record, handed back a second time, as a replayed request would.
    assert.equal(await acceptInvitation(col(), curator, 'second-hash'), false);

    const after = await col().findOne({ _id: curator._id });
    assert.equal(after.password_hash, 'first-hash', 'the second attempt must not overwrite the password');
  });

  it('leaves nothing for a later lookup to find', needsMongo(), async () => {
    await col().deleteMany({});
    const token = await invite();
    const { curator } = await findInvitation(col(), token);
    await acceptInvitation(col(), curator, 'a-hash');

    const { curator: again, reason } = await findInvitation(col(), token);
    assert.equal(again, null);
    assert.equal(reason, INVITATION_INVALID);
  });
});
