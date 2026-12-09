/**
 * Rate limits for the public API.
 *
 * A key says who is calling; it does not entitle the caller to the whole
 * database on demand. Two endpoints are expensive in a way the caller cannot
 * see: `/resistance` loads up to 100,000 documents into memory to count drug
 * columns, and `/download` reads an entire collection — for senterica that is
 * 502,789 documents, roughly 481 MB of JSON, assembled in the same process
 * that serves the dashboard.
 *
 * The budgets are per key rather than per address. One key behind a
 * university NAT must not be able to spend everyone else's allowance, and
 * equally a caller must not earn a fresh allowance by changing address.
 *
 * Two caveats worth knowing before relying on the numbers:
 *
 *   - The default store is per process. Behind a load balancer with two
 *     application nodes, or under pm2 in cluster mode, the effective ceiling
 *     is multiplied by the number of workers. A hard guarantee needs a shared
 *     store.
 *   - Limits bound requests, not bytes. They are a proxy for traffic, and a
 *     coarse one: `/download` of styphi is 14,100 genomes and of senterica is
 *     502,789.
 *
 * Every limit is settable from the environment, because the right number
 * depends on where this runs: on a metered network the ceiling is the hosting
 * traffic allowance rather than the server's comfort.
 *
 * This lives apart from the router so it can be tested without importing
 * `config/db.js`, which opens a connection as a side effect of being loaded.
 */

import { createHash } from 'node:crypto';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

/** Milliseconds in a minute, so the windows below read as minutes. */
const MINUTES = 60 * 1000;

/**
 * Read a positive integer from the environment, falling back to a default.
 *
 * Zero and negative values fall back too: `limit: 0` in express-rate-limit
 * blocks every request, which is never what an operator means by setting a
 * limit to nothing.
 *
 * @param {string} name Variable name.
 * @param {number} fallback Value to use when unset, zero or unparseable.
 * @param {object} [env] Environment to read.
 * @returns {number} The configured value.
 */
export function envInt(name, fallback, env = process.env) {
  const parsed = Number.parseInt(env[name] ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * A short, stable stand-in for an API key.
 *
 * Anywhere a key is held for longer than the request that carried it — this
 * module's limiter store, the confirmed-key cache in `apiKeyCache.js` — it is
 * held as a fingerprint instead, so a heap dump or a stray log of either
 * structure does not hand over live credentials. Truncating to 128 bits is
 * ample: these are compared for equality, never reversed.
 *
 * @param {string} token The API key as presented.
 * @returns {string} Hex fingerprint, 32 characters.
 */
export function fingerprint(token) {
  return createHash('sha256').update(String(token)).digest('hex').slice(0, 32);
}

/**
 * The budget a request counts against: its API key, where it has one.
 *
 * The key is fingerprinted so the limiter's store never holds a live
 * credential. A request without a key counts against its address instead;
 * `authenticateToken` rejects it a moment later either way.
 *
 * @param {import('express').Request} req Incoming request.
 * @returns {string} Store key.
 */
export function budgetFor(req) {
  const token = req.headers?.['x-api-key'] || req.query?.api_key;
  if (!token) {
    return `ip:${ipKeyGenerator(req.ip)}`;
  }
  return `key:${fingerprint(token)}`;
}

/**
 * The budget for a request that has not been authenticated yet, by address.
 *
 * Deliberately not `budgetFor`: keying the pre-auth limiter per key would
 * defeat it, because a caller could rotate invented keys for a fresh bucket
 * on every request.
 *
 * @param {import('express').Request} req Incoming request.
 * @returns {string} Store key.
 */
export function addressFor(req) {
  return `ip:${ipKeyGenerator(req.ip)}`;
}

/**
 * Build a limiter with the public API's shared conventions.
 *
 * @param {object} options Limiter options.
 * @param {number} options.windowMs Window length in milliseconds.
 * @param {number} options.limit Requests allowed per window.
 * @param {string} options.message Sentence shown to a caller who runs out.
 * @param {Function} [options.by] Key generator; defaults to per API key.
 * @returns {import('express').RequestHandler} Middleware.
 */
export function limiter({ windowMs, limit, message, by = budgetFor }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: by,
    message: { error: 'Too many requests', message, docs: '/api-docs' },
  });
}

/**
 * Before authentication, keyed by address.
 *
 * An invented key costs a MongoDB lookup every time, because only valid keys
 * are cached. This is what stops a flood of made-up keys reaching the
 * database.
 *
 * @returns {import('express').RequestHandler} Middleware.
 */
export function lookupLimiter() {
  return limiter({
    windowMs: envInt('API_LOOKUP_WINDOW_MINUTES', 15) * MINUTES,
    limit: envInt('API_LOOKUP_MAX', 120),
    by: addressFor,
    message: 'Too many unauthenticated requests from this address. Register a key at /api-register.',
  });
}

/**
 * The general per-key budget.
 *
 * Generous for a script that pages through results politely, a ceiling on one
 * that does not.
 *
 * @returns {import('express').RequestHandler} Middleware.
 */
export function keyLimiter() {
  return limiter({
    windowMs: envInt('API_WINDOW_MINUTES', 15) * MINUTES,
    limit: envInt('API_MAX', 300),
    message: 'This API key has made too many requests. The limit resets within the quarter hour.',
  });
}

/**
 * For `/resistance`, which reads up to 100,000 genomes per call.
 *
 * @returns {import('express').RequestHandler} Middleware.
 */
export function heavyLimiter() {
  return limiter({
    windowMs: envInt('API_HEAVY_WINDOW_MINUTES', 15) * MINUTES,
    limit: envInt('API_HEAVY_MAX', 30),
    message: 'Too many resistance-summary requests. Each call reads up to 100,000 genomes.',
  });
}

/**
 * For `/download`, which returns a whole organism in one response.
 *
 * Three an hour is enough to collect every organism in a morning, and not
 * enough to re-fetch the database continuously.
 *
 * @returns {import('express').RequestHandler} Middleware.
 */
export function downloadLimiter() {
  return limiter({
    windowMs: envInt('API_DOWNLOAD_WINDOW_MINUTES', 60) * MINUTES,
    limit: envInt('API_DOWNLOAD_MAX', 3),
    message: 'Too many full-dataset downloads. Each one reads an entire organism; please cache the result.',
  });
}
