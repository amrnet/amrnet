/**
 * The one HTTP helper the download stage uses.
 *
 * Downloads here run for tens of minutes against third-party APIs that
 * occasionally time out or rate-limit, so every request retries with
 * exponential backoff. The fetch implementation is injectable so the clients
 * can be tested without a network, which is the only way they can be tested
 * at all: neither upstream has a sandbox.
 */

/** How many times a failed request is retried before giving up. */
export const MAX_RETRIES = 5;

/** Base for the exponential backoff, in milliseconds. */
export const RETRY_BASE_MS = 1000;

/** Per-request timeout. Enterobase pages of 5000 strains are genuinely slow. */
export const REQUEST_TIMEOUT_MS = 120_000;

/** Status codes worth retrying: rate limits and transient server faults. */
const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);

/**
 * Wait, interruptibly.
 *
 * @param {number} ms Milliseconds.
 * @returns {Promise<void>} Resolves after the delay.
 */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Fetch JSON, retrying transient failures.
 *
 * A 4xx that is not a rate limit fails immediately: a bad token or a wrong
 * organism id will not fix itself, and retrying it five times just delays the
 * error the operator needs to see.
 *
 * @param {string} url Absolute URL.
 * @param {object} [options] Request options.
 * @param {string} [options.method] HTTP method. Defaults to GET.
 * @param {object} [options.headers] Request headers.
 * @param {object} [options.body] JSON body; sets Content-Type when given.
 * @param {Function} [options.fetchImpl] Fetch to use. Defaults to global fetch.
 * @param {Function} [options.onRetry] Called with (attempt, reason) before each wait.
 * @param {number} [options.retries] Attempts before giving up.
 * @param {number} [options.backoffMs] Base backoff, for tests that cannot wait.
 * @returns {Promise<object>} The parsed JSON body.
 * @throws {Error} When every attempt fails, or on a non-retryable status.
 */
export async function fetchJson(url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
    fetchImpl = globalThis.fetch,
    onRetry,
    retries = MAX_RETRIES,
    backoffMs = RETRY_BASE_MS,
  } = options;

  const init = {
    method,
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };
  if (body) init.body = JSON.stringify(body);

  let lastReason = 'no attempt was made';

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      // Network-level: DNS, connection reset, the timeout above.
      lastReason = error.message;
      if (attempt === retries) break;
      onRetry?.(attempt, lastReason);
      await sleep(backoffMs * 2 ** (attempt - 1));
      continue;
    }

    if (response.ok) {
      return response.json();
    }

    lastReason = `HTTP ${response.status}`;
    if (!RETRYABLE.has(response.status)) {
      throw new Error(`${method} ${url} failed: ${lastReason}`);
    }
    if (attempt === retries) break;
    onRetry?.(attempt, lastReason);
    await sleep(backoffMs * 2 ** (attempt - 1));
  }

  throw new Error(`${method} ${url} failed after ${retries} attempts: ${lastReason}`);
}
