/**
 * A short-lived cache of API keys that MongoDB has confirmed are active.
 *
 * The point of the cache is to keep a database round trip off every request.
 * The point of the expiry is that the cache is the only thing standing between
 * a deactivated key and continued access: before this existed the cache was a
 * plain `Map` that was never pruned, so setting `active: false` on a key had no
 * effect until the process restarted. A key revoked because it was leaked, or
 * because somebody was hammering the API, kept working indefinitely.
 *
 * So an entry is good for `ttlSeconds` from the moment the database confirmed
 * it, and a cache hit deliberately does not extend that. A key in constant use
 * is re-checked just as often as an idle one, which is the opposite of what a
 * performance cache would do and exactly what a revocation window needs: the
 * worst case between deactivating a key and it being refused is one TTL.
 *
 * One minute is the default because it is short enough that nobody has to think
 * about staleness and long enough that a busy key costs roughly one lookup a
 * minute rather than one per request.
 *
 * The complete fix is to invalidate on deactivation rather than wait for an
 * expiry, which is what `forget()` is for — the admin route that flips
 * `active` can call it. That only helps within a single process, though, so
 * with more than one application node the TTL remains the real guarantee.
 *
 * Keys are stored by fingerprint rather than verbatim, so a heap dump or a
 * stray log of this structure does not hand over live credentials.
 */

import { envInt, fingerprint } from './rateLimits.js';

/** Seconds an entry is trusted before the database is asked again. */
const DEFAULT_TTL_SECONDS = 60;

/** Entries held before the oldest are evicted. */
const DEFAULT_MAX_ENTRIES = 5000;

/**
 * Build a cache of confirmed-active API keys.
 *
 * @param {object} [options] Overrides, mainly for tests.
 * @param {number} [options.ttlSeconds] Lifetime of an entry.
 * @param {number} [options.maxEntries] Cap before eviction.
 * @param {Function} [options.now] Clock returning milliseconds.
 * @returns {{has: Function, remember: Function, forget: Function, size: number}} The cache.
 */
export function createApiKeyCache(options = {}) {
  const ttlMs = (options.ttlSeconds ?? envInt('API_KEY_CACHE_SECONDS', DEFAULT_TTL_SECONDS)) * 1000;
  const maxEntries = options.maxEntries ?? envInt('API_KEY_CACHE_MAX', DEFAULT_MAX_ENTRIES);
  const now = options.now ?? Date.now;

  /** @type {Map<string, number>} fingerprint to the time the entry stops being trusted. */
  const entries = new Map();

  /**
   * Drop the longest-held entries to get back under the cap.
   *
   * A `Map` iterates in insertion order and nothing here re-inserts on a hit,
   * so the first keys are the ones confirmed longest ago. Evicting a tenth at a
   * time keeps this O(n) occasionally rather than on every new key, and the
   * only cost of evicting too eagerly is a database lookup that would have
   * been avoided.
   *
   * @returns {void}
   */
  function evictOldest() {
    const target = Math.ceil(maxEntries / 10);
    let dropped = 0;
    for (const key of entries.keys()) {
      entries.delete(key);
      dropped += 1;
      if (dropped >= target) {
        break;
      }
    }
  }

  return {
    /**
     * Whether the database confirmed this key recently enough to skip asking again.
     *
     * @param {string} token The API key as presented.
     * @returns {boolean} True when the entry is present and unexpired.
     */
    has(token) {
      const key = fingerprint(token);
      const expiresAt = entries.get(key);
      if (expiresAt === undefined) {
        return false;
      }
      if (expiresAt > now()) {
        return true;
      }
      entries.delete(key);
      return false;
    },

    /**
     * Record that the database has just confirmed this key is active.
     *
     * @param {string} token The API key as presented.
     * @returns {void}
     */
    remember(token) {
      if (entries.size >= maxEntries) {
        evictOldest();
      }
      entries.set(fingerprint(token), now() + ttlMs);
    },

    /**
     * Forget a key immediately, for use when it is deactivated.
     *
     * @param {string} token The API key as presented.
     * @returns {boolean} True if an entry was removed.
     */
    forget(token) {
      return entries.delete(fingerprint(token));
    },

    /** @returns {number} Entries currently held, expired ones included. */
    get size() {
      return entries.size;
    },
  };
}
