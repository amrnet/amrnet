import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApiKeyCache } from './apiKeyCache.js';

/**
 * A cache with a clock the test controls.
 *
 * @param {object} [options] Cache options, minus the clock.
 * @returns {{cache: object, advance: Function}} The cache and a way to move time on.
 */
function withClock(options = {}) {
  let clock = 1_000_000;
  const cache = createApiKeyCache({ ...options, now: () => clock });
  return {
    cache,
    advance(seconds) {
      clock += seconds * 1000;
    },
  };
}

describe('createApiKeyCache', () => {
  it('knows a key the database has confirmed', () => {
    const { cache } = withClock({ ttlSeconds: 60 });
    assert.equal(cache.has('amrnet_abc'), false);
    cache.remember('amrnet_abc');
    assert.equal(cache.has('amrnet_abc'), true);
  });

  it('does not know a key it was never told about', () => {
    const { cache } = withClock({ ttlSeconds: 60 });
    cache.remember('amrnet_abc');
    assert.equal(cache.has('amrnet_other'), false);
  });

  it('forgets a key once the entry expires', () => {
    const { cache, advance } = withClock({ ttlSeconds: 60 });
    cache.remember('amrnet_abc');

    advance(59);
    assert.equal(cache.has('amrnet_abc'), true, 'still trusted inside the window');

    advance(2);
    assert.equal(cache.has('amrnet_abc'), false, 'the database has to be asked again');
  });

  it('does not extend the expiry on a cache hit', () => {
    // This is the whole point: a key in constant use must still be re-checked,
    // or deactivating a busy key would never take effect.
    const { cache, advance } = withClock({ ttlSeconds: 60 });
    cache.remember('amrnet_abc');

    for (let i = 0; i < 5; i += 1) {
      advance(10);
      cache.has('amrnet_abc');
    }

    advance(11);
    assert.equal(cache.has('amrnet_abc'), false, '61 seconds after validation, not after last use');
  });

  it('drops the expired entry rather than leaving it in the map', () => {
    const { cache, advance } = withClock({ ttlSeconds: 60 });
    cache.remember('amrnet_abc');
    assert.equal(cache.size, 1);

    advance(61);
    cache.has('amrnet_abc');
    assert.equal(cache.size, 0);
  });

  it('forgets a key on demand, for when one is deactivated', () => {
    const { cache } = withClock({ ttlSeconds: 60 });
    cache.remember('amrnet_abc');

    assert.equal(cache.forget('amrnet_abc'), true);
    assert.equal(cache.has('amrnet_abc'), false);
    assert.equal(cache.forget('amrnet_abc'), false, 'forgetting twice is not an error');
  });

  it('stays within its cap by evicting the longest-held entries', () => {
    const { cache } = withClock({ ttlSeconds: 60, maxEntries: 10 });

    for (let i = 0; i < 10; i += 1) {
      cache.remember(`amrnet_key_${i}`);
    }
    assert.equal(cache.size, 10);

    cache.remember('amrnet_one_too_many');

    assert.ok(cache.size <= 10, `size ${cache.size} should not exceed the cap`);
    assert.equal(cache.has('amrnet_one_too_many'), true, 'the newest key survives');
    assert.equal(cache.has('amrnet_key_0'), false, 'the oldest was evicted');
    assert.equal(cache.has('amrnet_key_9'), true, 'a recent one was not');
  });

  it('keeps working indefinitely under churn', () => {
    // An eviction bug here would either grow without bound or evict the key
    // just inserted, so push well past the cap and check both ends.
    const { cache } = withClock({ ttlSeconds: 60, maxEntries: 20 });

    for (let i = 0; i < 500; i += 1) {
      cache.remember(`amrnet_key_${i}`);
      assert.equal(cache.has(`amrnet_key_${i}`), true, `key ${i} should be known right after remembering it`);
      assert.ok(cache.size <= 20, `size ${cache.size} should not exceed the cap at iteration ${i}`);
    }
  });
});
