/**
 * Curator session handling for the admin dashboard.
 *
 * The token lives in sessionStorage rather than localStorage: a curator
 * session ends when the tab closes, so a shared or forgotten browser does not
 * leave the dashboard open to whoever sits down next.
 *
 * The API is served from a different origin than the dashboard in some
 * deployments, where a cookie would need SameSite=None and a credentialed CORS
 * policy that the server's wildcard `cors()` cannot express. So the token
 * travels in the Authorization header, and every admin request passes
 * `curatorAuthConfig()` to axios.
 */

const TOKEN_KEY = 'amrnet.curator.token';
const CURATOR_KEY = 'amrnet.curator.profile';
const EXPIRY_KEY = 'amrnet.curator.expiresAt';

/**
 * Read a key from sessionStorage, tolerating browsers that deny access to it.
 *
 * @param {string} key Storage key.
 * @returns {string|null} The stored value, or null.
 */
function read(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    // Private windows and locked-down settings can throw here. An unreadable
    // store means "not signed in", which is the safe answer.
    return null;
  }
}

/**
 * Write a key to sessionStorage, ignoring failures.
 *
 * @param {string} key Storage key.
 * @param {string} value Value to store.
 * @returns {void}
 */
function write(key, value) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // If we cannot persist the token the curator stays signed in for this
    // page view only, which is worse but not broken.
  }
}

/**
 * Forget the stored session.
 *
 * @returns {void}
 */
export function clearCuratorSession() {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(CURATOR_KEY);
    window.sessionStorage.removeItem(EXPIRY_KEY);
  } catch {
    // Nothing to clean up if the store is unavailable.
  }
}

/**
 * The current curator token, if there is one that has not expired.
 *
 * Checking the expiry here means an obviously stale token never costs a
 * round trip; the server is still the only thing that actually decides.
 *
 * @returns {string|null} The token, or null.
 */
export function getCuratorToken() {
  const token = read(TOKEN_KEY);
  if (!token) {
    return null;
  }

  const expiresAt = Number(read(EXPIRY_KEY));
  if (Number.isFinite(expiresAt) && expiresAt > 0 && Date.now() >= expiresAt) {
    clearCuratorSession();
    return null;
  }

  return token;
}

/**
 * The curator this session belongs to, as reported by the server at sign-in.
 *
 * @returns {{ username: string, name: string, role: string }|null} Profile, or null.
 */
export function getCuratorProfile() {
  const raw = read(CURATOR_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Store a session after a successful sign-in.
 *
 * @param {object} session Response body from POST /api/admin/auth/login.
 * @param {string} session.token Signed JWT.
 * @param {number} [session.expiresIn] Token lifetime in seconds.
 * @param {object} [session.curator] Curator profile.
 * @returns {void}
 */
export function setCuratorSession({ token, expiresIn, curator }) {
  write(TOKEN_KEY, token);
  if (curator) {
    write(CURATOR_KEY, JSON.stringify(curator));
  }
  if (Number.isFinite(expiresIn) && expiresIn > 0) {
    write(EXPIRY_KEY, String(Date.now() + expiresIn * 1000));
  }
}

/**
 * An axios request config carrying the curator token.
 *
 * Pass this to every call that hits a gated admin endpoint. When there is no
 * token the config is empty and the server answers 401, which the dashboard
 * handles by returning to the sign-in screen.
 *
 * @param {object} [extra] Extra axios config to merge in.
 * @returns {object} Axios request config.
 */
export function curatorAuthConfig(extra = {}) {
  const token = getCuratorToken();
  if (!token) {
    return extra;
  }
  return {
    ...extra,
    headers: {
      ...(extra.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  };
}

/**
 * Whether an axios error means "your session is no longer good".
 *
 * @param {object} error Error thrown by axios.
 * @returns {boolean} True for 401 and 403 responses.
 */
export function isAuthError(error) {
  const status = error?.response?.status;
  return status === 401 || status === 403;
}
