import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addressFor, budgetFor, downloadLimiter, envInt, fingerprint, heavyLimiter, limiter } from './rateLimits.js';

/**
 * A response stand-in that records what the limiter did to it.
 *
 * @returns {object} Fake response.
 */
function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    getHeader(name) {
      return this.headers[name];
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

/**
 * Send one request through a limiter.
 *
 * @param {Function} mw The limiter middleware.
 * @param {object} req Request stand-in.
 * @returns {Promise<{passed: boolean, res: object}>} Whether it reached the route.
 */
async function hit(mw, req) {
  const res = fakeRes();
  let passed = false;
  await mw(req, res, () => {
    passed = true;
  });
  return { passed, res };
}

/**
 * A request stand-in.
 *
 * @param {object} [options] Request parts.
 * @param {string} [options.key] API key, sent as a header.
 * @param {string} [options.queryKey] API key, sent as a query parameter.
 * @param {string} [options.ip] Source address.
 * @returns {object} Fake request.
 */
function req({ key, queryKey, ip = '198.51.100.7' } = {}) {
  return { ip, headers: key ? { 'x-api-key': key } : {}, query: queryKey ? { api_key: queryKey } : {} };
}

describe('envInt', () => {
  it('falls back when the variable is unset', () => {
    assert.equal(envInt('NOPE', 42, {}), 42);
  });

  it('reads a configured value', () => {
    assert.equal(envInt('X', 42, { X: '7' }), 7);
  });

  it('falls back rather than blocking every request when set to zero', () => {
    // express-rate-limit treats limit: 0 as "allow nothing", which is never
    // what an operator means by setting a limit to nothing.
    assert.equal(envInt('X', 42, { X: '0' }), 42);
  });

  it('falls back on a negative or unparseable value', () => {
    assert.equal(envInt('X', 42, { X: '-5' }), 42);
    assert.equal(envInt('X', 42, { X: 'lots' }), 42);
    assert.equal(envInt('X', 42, { X: '' }), 42);
  });
});

describe('budgetFor', () => {
  it('buckets by API key, not by address', () => {
    const fromHome = budgetFor(req({ key: 'amrnet_abc', ip: '198.51.100.7' }));
    const fromWork = budgetFor(req({ key: 'amrnet_abc', ip: '203.0.113.9' }));
    assert.equal(fromHome, fromWork);
  });

  it('gives different keys different budgets', () => {
    assert.notEqual(budgetFor(req({ key: 'amrnet_abc' })), budgetFor(req({ key: 'amrnet_xyz' })));
  });

  it('accepts the key as a query parameter too', () => {
    assert.equal(budgetFor(req({ key: 'amrnet_abc' })), budgetFor(req({ queryKey: 'amrnet_abc' })));
  });

  it('never puts the raw key in the bucket name', () => {
    const bucket = budgetFor(req({ key: 'amrnet_deadbeef' }));
    assert.ok(bucket.startsWith('key:'));
    assert.ok(!bucket.includes('deadbeef'), bucket);
  });

  it('falls back to the address when there is no key', () => {
    assert.ok(budgetFor(req()).startsWith('ip:'));
  });
});

describe('addressFor', () => {
  it('ignores the key, so rotating invented keys cannot win a fresh bucket', () => {
    const one = addressFor(req({ key: 'made-up-1', ip: '198.51.100.7' }));
    const two = addressFor(req({ key: 'made-up-2', ip: '198.51.100.7' }));
    assert.equal(one, two);
    assert.ok(one.startsWith('ip:'));
  });
});

describe('limiter', () => {
  it('lets the budget through and then refuses', async () => {
    const mw = limiter({ windowMs: 60_000, limit: 2, message: 'slow down' });
    const caller = req({ key: 'amrnet_one' });

    assert.equal((await hit(mw, caller)).passed, true);
    assert.equal((await hit(mw, caller)).passed, true);

    const third = await hit(mw, caller);
    assert.equal(third.passed, false);
    assert.equal(third.res.statusCode, 429);
    assert.equal(third.res.body.message, 'slow down');
    assert.equal(third.res.body.docs, '/api-docs');
  });

  it('spends each key its own budget', async () => {
    const mw = limiter({ windowMs: 60_000, limit: 1, message: 'slow down' });

    assert.equal((await hit(mw, req({ key: 'amrnet_one' }))).passed, true);
    assert.equal((await hit(mw, req({ key: 'amrnet_one' }))).passed, false);

    // A different key is unaffected by the first one running out.
    assert.equal((await hit(mw, req({ key: 'amrnet_two' }))).passed, true);
  });

  it('does not let one key behind a shared address spend another key’s allowance', async () => {
    const mw = limiter({ windowMs: 60_000, limit: 1, message: 'slow down' });
    const sharedIp = '203.0.113.9';

    assert.equal((await hit(mw, req({ key: 'amrnet_one', ip: sharedIp }))).passed, true);
    assert.equal((await hit(mw, req({ key: 'amrnet_two', ip: sharedIp }))).passed, true);
  });

  it('counts the pre-auth limiter by address however the key changes', async () => {
    const mw = limiter({ windowMs: 60_000, limit: 2, message: 'slow down', by: addressFor });
    const ip = '198.51.100.7';

    assert.equal((await hit(mw, req({ key: 'invented-1', ip }))).passed, true);
    assert.equal((await hit(mw, req({ key: 'invented-2', ip }))).passed, true);
    assert.equal((await hit(mw, req({ key: 'invented-3', ip }))).passed, false);
  });
});

describe('the endpoint limiters', () => {
  it('give each endpoint its own bucket rather than a shared one', async () => {
    // Separate instances matter: a caller who has used up /download should
    // still be able to read /resistance.
    const download = downloadLimiter();
    const heavy = heavyLimiter();
    assert.notEqual(download, heavy);

    const caller = req({ key: 'amrnet_one' });
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await hit(download, caller)).passed, true);
    }
    assert.equal((await hit(download, caller)).passed, false, 'the fourth download in an hour is refused');
    assert.equal((await hit(heavy, caller)).passed, true, 'but /resistance has its own budget');
  });

  it('honours an environment override', async () => {
    const before = process.env.API_DOWNLOAD_MAX;
    process.env.API_DOWNLOAD_MAX = '1';
    try {
      const mw = downloadLimiter();
      const caller = req({ key: 'amrnet_tight' });
      assert.equal((await hit(mw, caller)).passed, true);
      assert.equal((await hit(mw, caller)).passed, false);
    } finally {
      if (before === undefined) {
        delete process.env.API_DOWNLOAD_MAX;
      } else {
        process.env.API_DOWNLOAD_MAX = before;
      }
    }
  });
});

describe('fingerprint', () => {
  it('is stable for the same key', () => {
    assert.equal(fingerprint('amrnet_abc'), fingerprint('amrnet_abc'));
  });

  it('differs for different keys', () => {
    assert.notEqual(fingerprint('amrnet_abc'), fingerprint('amrnet_abd'));
  });

  it('does not contain the key it was made from', () => {
    assert.ok(!fingerprint('amrnet_deadbeef').includes('deadbeef'));
  });

  it('is a fixed-length hex string', () => {
    assert.match(fingerprint('amrnet_abc'), /^[0-9a-f]{32}$/);
    assert.match(fingerprint('x'.repeat(5000)), /^[0-9a-f]{32}$/);
  });
});
